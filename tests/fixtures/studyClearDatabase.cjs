const {applyMigrations}=require('./workspaceDatabase.cjs');
exports.installStudyClear=async pg=>{
 await pg.exec(`create table if not exists auth.users(id uuid primary key);
 create table if not exists public.pages(id text primary key,owner_id uuid,kind text,deleted_at bigint);`);
 await applyMigrations(pg,['20261105032115_study_deck_clear.sql','20261127110000_study_binary_review.sql','20261215090000_study_progressive_binary_review.sql']);
};
exports.clearTimes=async pg=>({data:(await pg.query('select get_study_clear_times() result')).rows[0].result,error:null});
