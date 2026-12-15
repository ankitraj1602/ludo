import p from 'puppeteer-core';
const [,,url,out,w,h]=process.argv;
const b=await p.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,protocolTimeout:3600000,args:['--allow-file-access-from-files','--ignore-gpu-blocklist','--use-angle=d3d11','--enable-gpu']});
const t=await b.newPage();await t.setViewport({width:+w,height:+h});
t.on('console',m=>console.log(m.text()));t.on('pageerror',e=>console.log('ERR',e.message));
await t.goto(url);await t.evaluate(()=>document.fonts.ready);
await t.waitForFunction('window.DONE!==false',{timeout:3000000});
await t.screenshot({path:out,omitBackground:true});await b.close();
