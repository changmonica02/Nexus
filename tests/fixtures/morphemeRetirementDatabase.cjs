const base=require('./morphemeDatabase.cjs');
const {applyMigrations}=require('./workspaceDatabase.cjs');
const migrations=['20261113035217_dictionary_legacy_morpheme_retired.sql','20261113035226_dictionary_review_cleanup.sql','20261125160000_dictionary_relation_hints_retired.sql'];
async function retire(pg){await pg.exec('reset role');await applyMigrations(pg,migrations);await pg.exec('set role authenticated');}
async function database(){const pg=await base.database();await retire(pg);return pg;}
module.exports={...base,database,retire,migrations};
