// Supabase RPC requests are lazy, awaitable builders, not plain promises.
// Keep the real fixture handler and its errors intact; cancellation only affects the response.
function withRpcCompatibility(client) {
  const rpc = client.rpc;
  client.rpc = function (...args) {
    let signal, pending;
    const aborted = () => ({data:null,error:{message:"AbortError: request aborted",code:""}});
    const execute = () => {
      if (!pending) pending = new Promise((resolve,reject) => {
        if (signal?.aborted) { resolve(aborted()); return; }
        const onAbort = () => resolve(aborted());
        signal?.addEventListener("abort",onAbort,{once:true});
        Promise.resolve().then(() => rpc.apply(client,args)).then(resolve,reject)
          .finally(() => signal?.removeEventListener("abort",onAbort));
      });
      return pending;
    };
    const request = {
      abortSignal(value) { signal=value; return request; },
      then(resolve,reject) { return execute().then(resolve,reject); },
      catch(reject) { return execute().catch(reject); },
      finally(callback) { return execute().finally(callback); },
    };
    return request;
  };
  return client;
}
module.exports = {withRpcCompatibility};
