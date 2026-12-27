const a=(t,s,n,o,r,i)=>({builtin:!0,code:i,manifest:{id:t,name:s,description:n,target:o,params:r,api:1,version:"1.0.0",author:"Kroma2D Studio"}}),e=(t,s,n,o,r,i=1)=>({key:t,label:s,type:"number",min:n,max:o,step:i,def:r}),m=[a("ecran-cathodique","Écran cathodique","Lignes de balayage, décalage des couleurs et vignette, en ×2 ou ×4.","animation",[e("scale","Agrandissement",2,6,3),e("lines","Lignes",0,1,.45,.01),e("shift","Décalage RVB",0,3,1),e("vignette","Vignette",0,1,.35,.01)],`
kroma.onRun(({frames,params:p})=>{const k=Math.round(p.scale);return{newTab:true,message:frames.length+' images traitées',frames:frames.map((f,n)=>{const o=kroma.image(f.width*k,f.height*k),W=o.width,H=o.height,at=(x,y,c)=>x<0||x>=f.width?0:f.data[(y*f.width+x)*4+c];for(let y=0;y<H;y++){const sy=(y/k)|0,row=1-p.lines*((y%k)===k-1?1:0);for(let x=0;x<W;x++){const i=(y*W+x)*4,u=x/W-.5,v=y/H-.5,g=row*(1-p.vignette*(u*u+v*v)*2),s=p.shift,xr=((x-s)/k)|0,xg=(x/k)|0,xb=((x+s)/k)|0,a=Math.max(at(xr,sy,3),at(xg,sy,3),at(xb,sy,3));o.data[i]=at(xr,sy,0)*(at(xr,sy,3)?1:0)*g;o.data[i+1]=at(xg,sy,1)*(at(xg,sy,3)?1:0)*g;o.data[i+2]=at(xb,sy,2)*(at(xb,sy,3)?1:0)*g;o.data[i+3]=a}}kroma.progress((n+1)/frames.length);return o})}});`),a("planche-contact","Planche-contact","Assemble toutes les images sur une seule planche, avec marges.","animation",[e("cols","Colonnes",1,16,4),e("gap","Marge",0,32,4),{key:"bg",label:"Fond",type:"color",def:"#222225"}],`
kroma.onRun(({frames,params:p})=>{const c=Math.min(p.cols,frames.length),r=Math.ceil(frames.length/c),w=frames[0].width,h=frames[0].height,g=p.gap,o=kroma.image(c*(w+g)+g,r*(h+g)+g),b=[1,3,5].map(i=>parseInt(p.bg.slice(i,i+2),16));for(let i=0;i<o.data.length;i+=4){o.data[i]=b[0];o.data[i+1]=b[1];o.data[i+2]=b[2];o.data[i+3]=255}frames.forEach((f,n)=>{const X=g+(n%c)*(w+g),Y=g+((n/c)|0)*(h+g);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const s=(y*w+x)*4,d=((Y+y)*o.width+X+x)*4,a=f.data[s+3]/255;for(let q=0;q<3;q++)o.data[d+q]=f.data[s+q]*a+o.data[d+q]*(1-a)}});return{newTab:true,frames:[o],message:c+' × '+r+' vignettes'}});`),a("ombre-portee","Ombre portée au sol","Projette la silhouette écrasée et inclinée sous le personnage.","animation",[e("squash","Écrasement",.05,.8,.28,.01),e("lean","Inclinaison",-1.5,1.5,.6,.01),e("alpha","Opacité",0,1,.45,.01)],`
kroma.onRun(({frames,params:p})=>({frames:frames.map(f=>{const W=f.width,H=f.height,o=kroma.image(W,H);let foot=-1;for(let y=H-1;y>=0&&foot<0;y--)for(let x=0;x<W;x++)if(f.data[(y*W+x)*4+3]>127){foot=y;break}if(foot<0)return f;for(let y=0;y<=foot;y++){const up=(foot-y)/p.squash,sy=Math.round(foot-up);if(sy<0)continue;for(let x=0;x<W;x++){const sx=Math.round(x-p.lean*(foot-y)/p.squash*p.squash);if(sx>=0&&sx<W&&f.data[(sy*W+sx)*4+3]>127)o.data[(y*W+x)*4+3]=255*p.alpha}}for(let i=0;i<o.data.length;i+=4){const a=f.data[i+3]/255,b=o.data[i+3]/255,t=a+b*(1-a);if(!t)continue;for(let q=0;q<3;q++)o.data[i+q]=f.data[i+q]*a/t;o.data[i+3]=t*255}return o}),message:'Ombre ajoutée à '+frames.length+' images'}));`),a("palette-gpl","Palette du projet","Compte les couleurs réellement utilisées et les enregistre en .gpl et .hex.","project",[e("max","Couleurs au plus",2,256,64)],`
kroma.onRun(({frames,params:p,project})=>{const m=new Map();for(const f of frames)for(let i=0;i<f.data.length;i+=4)if(f.data[i+3]>127){const k=f.data[i]<<16|f.data[i+1]<<8|f.data[i+2];m.set(k,(m.get(k)||0)+1)}const l=[...m].sort((a,b)=>b[1]-a[1]).slice(0,p.max).map(x=>x[0]),h=c=>c.toString(16).padStart(6,'0');return{message:m.size+' couleurs utilisées, '+l.length+' enregistrées',files:[{name:project.name+'.gpl',data:'GIMP Palette\\nName: '+project.name+'\\nColumns: 8\\n#\\n'+l.map(c=>(c>>16)+' '+(c>>8&255)+' '+(c&255)+'\\t#'+h(c)).join('\\n')+'\\n'},{name:project.name+'.hex',data:l.map(h).join('\\n')+'\\n'}]}});`),a("controle-boucle","Contrôle de boucle","Compare les images voisines et signale les doublons et les sauts, dernière vers première comprise.","project",[e("jump","Seuil de saut",1.2,6,2.2,.1)],`
kroma.onRun(({frames,params:p,project})=>{if(frames.length<2)return{message:'Il faut au moins deux images'};const d=frames.map((f,i)=>{const g=frames[(i+1)%frames.length];let s=0;for(let k=0;k<f.data.length;k+=4){const a=f.data[k+3]/255,b=g.data[k+3]/255;s+=Math.abs(f.data[k]*a-g.data[k]*b)+Math.abs(f.data[k+1]*a-g.data[k+1]*b)+Math.abs(f.data[k+2]*a-g.data[k+2]*b)+Math.abs(a-b)*255}return s/(f.data.length/4)}),m=[...d].sort((a,b)=>a-b)[d.length>>1]||1e-6,out=[];d.forEach((v,i)=>{const n=(i+1)+' → '+((i+1)%frames.length+1);if(v===0)out.push('doublon '+n);else if(v>m*p.jump)out.push('saut '+n+' (×'+(v/m).toFixed(1)+')')});return{message:out.length?out.join(', '):'Boucle régulière sur '+frames.length+' images',files:[{name:project.name+'_boucle.csv',data:'transition;ecart\\n'+d.map((v,i)=>(i+1)+'-'+((i+1)%frames.length+1)+';'+v.toFixed(3)).join('\\n')}]}});`)],l=`/** API des extensions Kroma2D Studio, version 1.
 * Une extension .k2dplugin est une archive ZIP contenant manifest.json et main.js.
 * main.js s'exécute dans un Worker isolé : ni réseau, ni fichiers, ni interface.
 */
interface KromaImage { width: number; height: number; data: Uint8ClampedArray /* RVBA, 4 octets par pixel */ }
interface KromaContext {
  project: { name: string; width: number; height: number; fps: number; tags: { name: string; from: number; to: number }[]; durations: number[] };
  /** target "frame" : l'image active. "animation" ou "project" : toutes les images. */
  frames: KromaImage[];
  /** Valeurs choisies par l'utilisateur pour chaque réglage du manifest. */
  params: Record<string, number | string | boolean>;
}
interface KromaResult {
  /** Images résultat, toutes de même taille. Même taille et même nombre que l'entrée : remplacées ; sinon nouvel onglet. */
  frames?: KromaImage[];
  newTab?: boolean;
  /** Fichiers proposés à l'enregistrement. */
  files?: { name: string; data: string | Uint8Array }[];
  message?: string;
}
declare const kroma: {
  /** À appeler une fois : la fonction reçoit le contexte et renvoie le résultat. */
  onRun(fn: (ctx: KromaContext) => KromaResult | Promise<KromaResult>): void;
  progress(value0to1: number): void;
  log(...values: unknown[]): void;
  image(width: number, height: number): KromaImage;
};
/** manifest.json */
interface KromaManifest {
  id: string; name: string; version: string; author: string; description: string; api: 1;
  target: 'frame' | 'animation' | 'project';
  params: { key: string; label: string; type: 'number' | 'color' | 'choice' | 'toggle'; min?: number; max?: number; step?: number; def: number | string | boolean; choices?: { value: string; label: string }[] }[];
}
`;export{l as PLUGIN_API_DTS,m as SAMPLE_PLUGINS};
