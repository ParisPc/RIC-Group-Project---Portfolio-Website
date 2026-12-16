const fs = require('node:fs');
const crypto = require('node:crypto');
const mysql = require('mysql2');
const mysqlPromise = require('mysql2/promise');

async function main() {
    let input = '';
    for await (const chunk of process.stdin) input += chunk;
    const payload = JSON.parse(input);
    const temporaryPassword = Buffer.from(payload.temporaryPassword, 'base64').toString('utf8');
    const rootPassword = Buffer.from(payload.rootPassword, 'base64').toString('utf8');
    const appPassword = crypto.randomBytes(32).toString('hex');
    const connection = await mysqlPromise.createConnection({
        host: '127.0.0.1',
        port: 3306,
        user: 'root',
        password: temporaryPassword,
        multipleStatements: true
    });

    try {
        await connection.query("ALTER USER 'root'@'localhost' IDENTIFIED BY " + mysql.escape(rootPassword));
        const [existing] = await connection.execute(
            'SELECT COUNT(*) AS table_count FROM information_schema.tables WHERE table_schema=?',
            ['portfolio_website']
        );
        if (existing[0].table_count !== 0) {
            throw new Error('TARGET_DATABASE_NOT_EMPTY');
        }

        let schema = fs.readFileSync(payload.schemaPath, 'utf8');
        const placeholder = "'REPLACE_WITH_STRONG_PASSWORD'";
        if (schema.split(placeholder).length !== 2) {
            throw new Error('SCHEMA_PASSWORD_PLACEHOLDER_INVALID');
        }
        schema = schema.replace(placeholder, mysql.escape(appPassword));
        await connection.query(schema);

        const [created] = await connection.execute(
            "SELECT table_name FROM information_schema.tables WHERE table_schema=? AND table_type='BASE TABLE' ORDER BY table_name",
            ['portfolio_website']
        );
        const expected = ['education', 'portfolio_sessions', 'portfolios', 'projects', 'skills', 'user_skills', 'users'];
        const actual = created.map(row => row.table_name);
        if (JSON.stringify(actual) !== JSON.stringify(expected)) {
            throw new Error('SCHEMA_TABLE_VERIFICATION_FAILED');
        }
        const [views] = await connection.execute(
            "SELECT table_name FROM information_schema.views WHERE table_schema=? AND table_name='public_portfolios'",
            ['portfolio_website']
        );
        if (views.length !== 1) {
            throw new Error('PUBLIC_VIEW_VERIFICATION_FAILED');
        }
    } finally {
        await connection.end();
    }

    let env = fs.readFileSync(payload.envPath, 'utf8');
    const values = {
        DB_HOST: '127.0.0.1',
        DB_PORT: '3306',
        DB_NAME: 'portfolio_website',
        DB_USER: 'portfolio_app',
        DB_PASSWORD: appPassword,
        DB_SSL_CA: payload.caPath.replace(/\\/g, '/')
    };
    for (const [key, value] of Object.entries(values)) {
        const pattern = new RegExp(`^${key}=.*$`, 'm');
        if (!pattern.test(env)) throw new Error('ENV_TEMPLATE_MISSING_' + key);
        env = env.replace(pattern, `${key}=${value}`);
    }
    const envTemp = payload.envPath + '.tmp';
    fs.writeFileSync(envTemp, env, { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(envTemp, payload.envPath);

    const appConnection = await mysqlPromise.createConnection({
        host: '127.0.0.1',
        port: 3306,
        database: 'portfolio_website',
        user: 'portfolio_app',
        password: appPassword,
        ssl: { ca: fs.readFileSync(payload.caPath), rejectUnauthorized: true }
    });
    try {
        await appConnection.query('SELECT 1');
        const [tables] = await appConnection.execute(
            "SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE() AND table_type='BASE TABLE' ORDER BY table_name"
        );
        const actual = tables.map(row => row.table_name);
        const expected = ['education', 'portfolio_sessions', 'portfolios', 'projects', 'skills', 'user_skills', 'users'];
        if (JSON.stringify(actual) !== JSON.stringify(expected)) {
            throw new Error('APP_ACCOUNT_TABLE_VERIFICATION_FAILED');
        }
    } finally {
        await appConnection.end();
    }

    process.stdout.write('Schema applied; verified six tables and TLS database access.\n');
}

main().catch(error => {
    const reason = error.code || (/^[A-Z0-9_]+$/.test(error.message) ? error.message : 'DATABASE_SETUP_ERROR');
    process.stderr.write('Local setup failed: ' + reason + '\n');
    process.exitCode = 1;
});
