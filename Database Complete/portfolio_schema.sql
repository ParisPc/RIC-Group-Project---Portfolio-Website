-- =============================================================
-- Portfolio Bros - Database Schema (MySQL 8.0 / Amazon RDS)
-- Run this ONCE, as the RDS master user.
-- Table names are all lowercase because MySQL on RDS (Linux)
-- treats table names as case-sensitive.
-- =============================================================

CREATE DATABASE IF NOT EXISTS portfolio_website
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE portfolio_website;

-- 1. USERS  (register.html / login.html)
-- password_hash must hold a bcrypt/argon2 hash made by the app,
-- NEVER the plain-text password.
CREATE TABLE users (
    user_id       INT AUTO_INCREMENT PRIMARY KEY,
    first_name    VARCHAR(50)  NOT NULL,
    last_name     VARCHAR(50)  NOT NULL,
    username      VARCHAR(30)  NOT NULL UNIQUE,
    email         VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. PORTFOLIOS  (editor.html: "Short introduction" + "About me")
-- One portfolio per user.
CREATE TABLE portfolios (
    portfolio_id INT AUTO_INCREMENT PRIMARY KEY,
    user_id      INT NOT NULL UNIQUE,
    headline     VARCHAR(255),              -- short introduction
    about_me     TEXT,
    visibility   ENUM('public', 'private') NOT NULL DEFAULT 'private',
    created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 3. PROJECTS  (editor.html: name, description, contribution, tools, link)
-- project_type is the small category tag shown above the project
-- (e.g. "Web Development"). tools_used is comma-separated text.
CREATE TABLE projects (
    project_id    INT AUTO_INCREMENT PRIMARY KEY,
    portfolio_id  INT NOT NULL,
    project_name  VARCHAR(100) NOT NULL,
    description   TEXT,
    contribution  TEXT,
    tools_used    VARCHAR(255),
    project_url   VARCHAR(255),
    project_date  DATE,
    project_type  VARCHAR(50),
    FOREIGN KEY (portfolio_id) REFERENCES portfolios(portfolio_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 4. EDUCATION  (editor.html: "Major" = field_of_study,
--                "Expected graduation" = end_date)
CREATE TABLE education (
    education_id   INT AUTO_INCREMENT PRIMARY KEY,
    user_id        INT NOT NULL,
    institution    VARCHAR(150) NOT NULL DEFAULT 'Rhode Island College',
    degree         VARCHAR(100),
    field_of_study VARCHAR(100),
    start_date     DATE,
    end_date       DATE,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
) ENGINE=InnoDB;

-- 5. SKILLS  (shared list; the editor's comma-separated skills
--             are split by the app and stored here once each)
CREATE TABLE skills (
    skill_id       INT AUTO_INCREMENT PRIMARY KEY,
    skill_name     VARCHAR(100) NOT NULL UNIQUE,
    skill_category VARCHAR(100)
) ENGINE=InnoDB;

-- 6. USER_SKILLS  (links users to skills)
-- The editor does not ask for a level, so it is optional (NULL).
CREATE TABLE user_skills (
    user_id           INT NOT NULL,
    skill_id          INT NOT NULL,
    proficiency_level ENUM('Beginner', 'Intermediate', 'Advanced', 'Expert') NULL,
    PRIMARY KEY (user_id, skill_id),
    FOREIGN KEY (user_id)  REFERENCES users(user_id)   ON DELETE CASCADE,
    FOREIGN KEY (skill_id) REFERENCES skills(skill_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 7. PERSISTENT EXPRESS SESSIONS
CREATE TABLE portfolio_sessions (
    session_id   VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    expires_at   BIGINT UNSIGNED NOT NULL,
    session_data MEDIUMTEXT NOT NULL,
    PRIMARY KEY (session_id),
    KEY idx_portfolio_sessions_expires_at (expires_at)
) ENGINE=InnoDB;

-- =============================================================
-- BASIC SECURITY
-- =============================================================

-- A. Public view: use this for portfolio.html so public pages never
--    read the users table directly (no email / password_hash exposed).
CREATE OR REPLACE VIEW public_portfolios AS
SELECT
    p.portfolio_id,
    u.user_id,
    u.username,
    u.first_name,
    u.last_name,
    p.headline,
    p.about_me
FROM portfolios p
JOIN users u ON u.user_id = p.user_id
WHERE p.visibility = 'public';

-- B. Least-privilege account for the website.
--
CREATE USER IF NOT EXISTS 'portfolio_app'@'%'
    IDENTIFIED BY 'REPLACE_WITH_STRONG_PASSWORD'
    REQUIRE SSL;

GRANT SELECT, INSERT, UPDATE ON portfolio_website.users TO 'portfolio_app'@'%';
GRANT SELECT, INSERT, UPDATE ON portfolio_website.portfolios TO 'portfolio_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON portfolio_website.projects TO 'portfolio_app'@'%';
GRANT SELECT, INSERT, UPDATE ON portfolio_website.education TO 'portfolio_app'@'%';
GRANT SELECT, INSERT, UPDATE ON portfolio_website.skills TO 'portfolio_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON portfolio_website.user_skills TO 'portfolio_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON portfolio_website.portfolio_sessions TO 'portfolio_app'@'%';
GRANT SELECT ON portfolio_website.public_portfolios TO 'portfolio_app'@'%';
-- The app account cannot delete users or modify the schema.
