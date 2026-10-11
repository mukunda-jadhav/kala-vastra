import {HttpError} from './domain.js';
// Inspect the central directory before ExcelJS inflates any ZIP entries.
export function checkWorkbookArchive(bytes:Buffer){
 const invalid=()=>{throw new HttpError(400,'Invalid or oversized Excel archive');};
 let end=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(bytes.readUInt32LE(i)===0x06054b50){end=i;break;}
 if(end<0)return invalid();
 const count=bytes.readUInt16LE(end+10),size=bytes.readUInt32LE(end+12),start=bytes.readUInt32LE(end+16);
 if(count>200||start+size>end||bytes.readUInt16LE(end+4)!==0||bytes.readUInt16LE(end+6)!==0)return invalid();
 let offset=start,total=0;
 for(let i=0;i<count;i++){
  if(offset+46>start+size||bytes.readUInt32LE(offset)!==0x02014b50)return invalid();
  const expanded=bytes.readUInt32LE(offset+24);total+=expanded;
  if(expanded>10*1024*1024||total>20*1024*1024||(bytes.readUInt16LE(offset+8)&1))return invalid();
  offset+=46+bytes.readUInt16LE(offset+28)+bytes.readUInt16LE(offset+30)+bytes.readUInt16LE(offset+32);
 }
 if(offset!==start+size)return invalid();
}
