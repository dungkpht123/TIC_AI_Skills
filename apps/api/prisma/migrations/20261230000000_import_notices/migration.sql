-- AlterTable
ALTER TABLE "import_jobs" ADD COLUMN     "notices" TEXT[];

-- The same content may come once without a commit (ZIP) and again with one (GitHub).
DROP INDEX "skill_versions_canonical_digest_skill_id_key";
CREATE UNIQUE INDEX "skill_versions_canonical_digest_skill_id_source_commit_sha_key" ON "skill_versions"("canonical_digest", "skill_id", "source_commit_sha") NULLS NOT DISTINCT;
