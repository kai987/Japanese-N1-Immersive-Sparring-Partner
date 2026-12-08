import { createServer } from 'node:http'
const port=Number(process.env.N1_IDB_LAB_PORT||4197)
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid lab port')
// Playwright intercepts only the test routes. This listener proves the
// loopback origin is reachable and serves no production or user files.
createServer((request,response)=>{
  if(request.url==='/health'){response.writeHead(200,{'Content-Type':'text/plain'});response.end('ok')}
  else{response.writeHead(404);response.end('Lab route must be intercepted by tests')}
}).listen(port,'127.0.0.1')
