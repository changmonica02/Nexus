// Shared legacy-cloud contract: the incremental migration is not installed in
// these fixtures. A successful empty-array response is NOT a missing RPC.
const incrementalNames=new Set(["workspace_sync_watermark","pull_workspace_changes"]);
function missingWorkspaceRpc(name){
 return incrementalNames.has(name)?{code:"PGRST202",message:"RPC not installed in legacy workspace fixture"}:null;
}
module.exports={missingWorkspaceRpc};
