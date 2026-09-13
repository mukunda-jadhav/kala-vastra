import type {ImgHTMLAttributes} from 'react';

export function imageSource(src:string,width:number){
 if(/^\/images\/\d+\.jpg$/.test(src))return src.replace('.jpg',`-${width}.webp`);
 // Only transform unsigned, original Cloudinary uploads; leave other URLs intact.
 if(/^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/v\d+\//.test(src))return src.replace('/image/upload/',`/image/upload/f_auto,q_auto,w_${width},c_limit/`);
 return src;
}
export function ShopImage({src='',sizes='(max-width: 650px) 46vw, 25vw',loading='lazy',...props}:ImgHTMLAttributes<HTMLImageElement>){
 const responsive=imageSource(src,360)!==src;
 return <img {...props} src={responsive?imageSource(src,720):src} srcSet={responsive?[360,720,1200].map(w=>`${imageSource(src,w)} ${w}w`).join(', '):undefined} sizes={responsive?sizes:undefined} loading={loading} decoding="async" onError={e=>{const img=e.currentTarget;if(img.getAttribute('src')!==src){img.removeAttribute('srcset');img.src=src;}}}/>;
}
