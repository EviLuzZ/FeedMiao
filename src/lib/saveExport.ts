import {isNativeAndroid,nativeServices} from './nativeServices.ts';

export interface ExportResult {ok:boolean;message:string;method:'native'|'download';cancelled?:boolean}
type WritableFile = {write(data:Blob):Promise<void>;close():Promise<void>};
type SavePicker = (options:{suggestedName:string;types:{description:string;accept:Record<string,string[]>}[]})=>Promise<{name:string;createWritable():Promise<WritableFile>}>;
let busy=false;
/** The Android Storage Access Framework owns the destination and file name.
 * Never report success before the provider has finished writing the content. */
export async function saveExport(filename:string,content:string,mime:string):Promise<ExportResult>{
  const method=isNativeAndroid()?'native':'download';
  const failure=(message:string,cancelled=false):ExportResult=>({ok:false,method,message,cancelled});
  if(busy)return failure('Un altro salvataggio è in corso.');
  busy=true;
  try{
    if(method==='native'){
      const plugin=nativeServices();
      if(!plugin) return failure('Il selettore file non è disponibile.');
      const result=await plugin.saveExport({filename,content,mime});
      if(!result.saved)return failure('Salvataggio annullato.',true);
      return {ok:true,method,message:'File salvato correttamente.'};
    }
    const picker=(window as Window&{showSaveFilePicker?:SavePicker}).showSaveFilePicker;
    const blob=new Blob([content],{type:mime});
    if(picker){
      const ext=filename.slice(filename.lastIndexOf('.'));
      const file=await picker.call(window,{suggestedName:filename,types:[{description:'File FeedMiao',accept:{[mime]:[ext]}}]});
      const stream=await file.createWritable();await stream.write(blob);await stream.close();
      return {ok:true,method,message:'File salvato: '+file.name};
    }
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
    return {ok:true,method,message:'Download avviato: controlla la cartella di download o la destinazione scelta nel browser.'};
  }catch(error){
    return error instanceof DOMException&&error.name==='AbortError'?failure('Salvataggio annullato.',true):failure('Impossibile salvare il file. Verifica lo spazio e la destinazione.');
  }finally{busy=false;}
}
