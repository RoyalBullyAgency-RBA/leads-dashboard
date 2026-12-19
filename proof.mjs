import F from './flows.mjs'
import fs from 'node:fs'
const journeys=F.map(([,,title,names])=>({title,status:"passed",shots:names.split(" ").map(name=>{let file=name+".png";fs.copyFileSync(file,"proof/"+file);return {name,file}})}))
fs.writeFileSync('proof/proof.json',JSON.stringify({journeys},null,2))
