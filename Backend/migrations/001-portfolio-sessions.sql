CREATE TABLE IF NOT EXISTS portfolio_website.portfolio_sessions (
    session_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    expires_at BIGINT UNSIGNED NOT NULL,
    session_data MEDIUMTEXT NOT NULL,
    PRIMARY KEY (session_id),
    KEY idx_portfolio_sessions_expires_at (expires_at)
) ENGINE=InnoDB;

GRANT SELECT, INSERT, UPDATE, DELETE
ON portfolio_website.portfolio_sessions
TO 'portfolio_app'@'%';
