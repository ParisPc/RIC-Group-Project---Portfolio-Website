-- =============================================================
-- Portfolio Bros - TEST DATA ONLY
-- Run AFTER portfolio_schema.sql, and only on a dev/test database.
-- Do NOT run on the live site: it creates a fake account.
-- =============================================================

USE portfolio_website;

-- Test user (password_hash is a dummy value, so this account cannot log in)
INSERT INTO users (first_name, last_name, username, email, password_hash)
VALUES ('Test', 'Student', 'teststudent', 'student@example.com', 'DUMMY_HASH_NOT_A_REAL_PASSWORD');

INSERT INTO portfolios (user_id, headline, about_me, visibility)
VALUES (1,
        'Business student interested in marketing and technology',
        'A collection of academic and professional work.',
        'public');

INSERT INTO projects
    (portfolio_id, project_name, description, contribution, tools_used,
     project_url, project_date, project_type)
VALUES
    (1, 'Marketing Research Project',
     'Research and analysis completed for a college course',
     'Collected survey data and wrote the final report',
     'Excel, PowerPoint',
     'https://example.com/project', '2026-04-15', 'Marketing');

INSERT INTO education (user_id, institution, degree, field_of_study, start_date, end_date)
VALUES (1, 'Rhode Island College', 'Bachelor of Science', 'Business', '2023-09-01', '2027-05-15');

INSERT INTO skills (skill_name, skill_category)
VALUES ('Microsoft Excel', 'Technical'),
       ('SQL', 'Technical'),
       ('Communication', 'Professional');

INSERT INTO user_skills (user_id, skill_id, proficiency_level)
VALUES (1, 1, 'Advanced'),
       (1, 2, NULL);

-- =============================================================
-- TESTS
-- =============================================================

-- Test 1 - Display user portfolio
SELECT u.first_name, u.last_name, p.headline, p.about_me, p.visibility
FROM users u
JOIN portfolios p ON u.user_id = p.user_id
WHERE u.user_id = 1;

-- Test 2 - Show all projects for a portfolio
SELECT project_name, description, contribution, tools_used, project_url, project_type
FROM projects
WHERE portfolio_id = 1;

-- Test 3 - Education
SELECT institution, degree, field_of_study, end_date AS expected_graduation
FROM education
WHERE user_id = 1;

-- Test 4 - Display user's skills
SELECT s.skill_name, s.skill_category, us.proficiency_level
FROM user_skills us
JOIN skills s ON us.skill_id = s.skill_id
WHERE us.user_id = 1;

-- Test 5 - Add a new project
INSERT INTO projects (portfolio_id, project_name, description, project_type)
VALUES (1, 'Database Design Project', 'Designed and tested a relational database', 'Technology');

-- Test 6 - Change portfolio visibility
UPDATE portfolios SET visibility = 'private' WHERE portfolio_id = 1;

SELECT portfolio_id, visibility FROM portfolios WHERE portfolio_id = 1;

-- Test 7 - Duplicate email should FAIL (expected error)
-- INSERT INTO users (first_name, last_name, username, email, password_hash)
-- VALUES ('Dup', 'User', 'dupuser', 'student@example.com', 'x');

-- Test 8 - ONLY if you used portfolio_schema.sql (the secured version):
-- the public view should NOT show the portfolio now that it is private.
-- SELECT * FROM public_portfolios WHERE username = 'teststudent';   -- expect 0 rows
