import ui from '../../STORE-UI.json';
export default ui;
export function applyStoreUI(){
 const t=ui.theme, root=document.documentElement;
 const tokens:Record<string,string>={wine:t.primary,'wine-dark':t.primaryDark,rose:t.accentSoft,paper:t.background,surface:t.surface,text:t.text,muted:t.muted,line:t.border,'control-border':t.controlBorder,'focus-ring':t.primary,serif:t.headingFont,'body-font':t.bodyFont,'radius-control':t.buttonRadius,'card-radius':t.cardRadius,'content-width':t.contentWidth,'admin-ink':t.text,'admin-muted':t.muted,'admin-border':t.border,'admin-soft':t.accentSoft};
 Object.entries(tokens).forEach(([key,value])=>root.style.setProperty('--'+key,value));
 root.style.fontSize=t.fontSize;root.style.fontFamily=t.bodyFont;root.style.color=t.text;root.style.background=t.background;
 root.dataset.heroSide=ui.layout.heroImageSide;
 root.style.setProperty('--product-columns',String(Math.max(2,Math.min(5,ui.layout.productColumns))));
 root.style.setProperty('--mobile-columns',String(Math.max(1,Math.min(2,ui.layout.mobileProductColumns))));
 document.title=ui.brand.name+' — '+ui.brand.tagline;
 document.querySelector('meta[name="description"]')?.setAttribute('content',ui.brand.description);
 document.querySelector('meta[name="theme-color"]')?.setAttribute('content',t.primary);
 const style=document.createElement('style');style.id='store-custom-css';style.textContent=ui.customCss;document.head.append(style);
}
