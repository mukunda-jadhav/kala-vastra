import {readFileSync} from 'node:fs';
const ui=JSON.parse(readFileSync(new URL('./STORE-UI.json',import.meta.url),'utf8'));
const assert=(ok,message)=>{if(!ok)throw new Error('STORE-UI.json: '+message);};
assert(ui.brand?.name?.trim(),'brand.name is required');
assert(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ui.brand.supportEmail),'provide a supportEmail');
assert(['left','right'].includes(ui.layout.heroImageSide),'heroImageSide must be left or right');
assert(Number.isInteger(ui.layout.productColumns)&&ui.layout.productColumns>=2&&ui.layout.productColumns<=5,'productColumns must be 2–5');
assert([1,2].includes(ui.layout.mobileProductColumns),'mobileProductColumns must be 1 or 2');
assert(Array.isArray(ui.home?.slides)&&ui.home.slides.length>0,'provide at least one hero slide');
for(const slide of ui.home.slides){assert(slide.title&&slide.image,'each slide needs a title and image');assert(/^\/(?!\/)/.test(slide.link),'slide links must be local paths such as /shop');}
for(const [key,value] of Object.entries(ui.theme)){assert(typeof value==='string'&&value.trim(),`theme.${key} must be a non-empty string`);}
assert(typeof ui.customCss==='string','customCss must be a string');
console.log('Store UI configuration valid');
