import {layout} from './arena.ts'
self.onmessage=({data})=>{
 const scene=layout(data.room)
 self.postMessage({key:data.key,scene},{transfer:[scene.tiles.buffer]})
}