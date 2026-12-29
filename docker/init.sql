-- Runs once, when the database volume is created.
-- The API signs in as tic_skills_app, which does not own the tables,
-- so it cannot disable the triggers that protect the audit log and releases.
CREATE ROLE tic_skills_app LOGIN PASSWORD 'tic_skills_app';
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO tic_skills_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE ON SEQUENCES TO tic_skills_app;
