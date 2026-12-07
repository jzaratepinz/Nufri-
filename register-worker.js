/* Offline access is limited to the public interface; cloud operations still require connection. */
if ("serviceWorker" in navigator) {
  window.addEventListener("load",()=>{
    navigator.serviceWorker.register("./service-worker.js",{updateViaCache:"none"}).catch(()=>{});
  });
}
