import {tools,type Tool,type Args} from './contracts.ts'
export function rpc({id,method,params}:{id:number,method:string,params?:{name:string,arguments:unknown}}){
 const header={jsonrpc:'2.0',id}
 if(method==='initialize')return {...header,result:{protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'foundry',version:'1.0'}}}
 if(method==='tools/list')return {...header,result:{tools:Object.entries(tools).map(([name,s])=>({name,inputSchema:s.json}))}}
 if(method!=='tools/call')return {...header,error:{code:-32601,message:'Unknown method'}}
 if(!params||!Object.hasOwn(tools,params.name)||!tools[params.name as Tool].valid(params.arguments))return {...header,error:{code:-32602,message:'Invalid recipe'}}
 return {...header,result:{content:[{type:'text',text:JSON.stringify(params.arguments)}],structuredContent:params.arguments}}
}
export function call<K extends Tool>(name:K,candidate:unknown,fallback:()=>Args<K>):Args<K>{
 try{
  const args=typeof candidate==='string'?JSON.parse(candidate):candidate
  const out=rpc({id:1,method:'tools/call',params:{name,arguments:args}})
  if('result' in out&&'structuredContent' in out.result)return out.result.structuredContent as Args<K>
 }catch{/* malformed JSON */}
 const safe=fallback()
 if(!tools[name].valid(safe))throw Error(`Invalid internal recipe: ${name}`)
 return safe
}