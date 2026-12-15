import{a2 as p,aA as S}from"./index-DdrD-5en.js";import{w as m}from"./request-DaCJem4u.js";const c="puchi-catalog-cache-v1",i="puchi-gallery-cache-v1",A=300*1e3,f="site-assets",g="gallery",v=new Set(["avif","gif","jpeg","jpg","png","webp"]),l=new Map,u=new Map,_=`
  id,
  slug,
  name,
  category,
  categories,
  description,
  is_custom,
  is_active,
  is_featured,
  is_best_seller,
  is_new_arrival,
  allow_custom_name,
  allow_name_plate,
  allow_product_box,
  created_at,
  product_variants (
    id,
    name,
    price,
    discount_price,
    stock,
    image_url,
    image_urls,
    is_active
  )
`,h=e=>{const t=Date.now(),a=l.get(e);if(a&&a.expiresAt>t)return a.data;if(typeof window>"u")return null;try{const s=window.sessionStorage.getItem(e);if(!s)return null;const n=JSON.parse(s);return!n||n.expiresAt<=t?(window.sessionStorage.removeItem(e),null):(l.set(e,n),n.data)}catch{return null}},y=(e,t,a=A)=>{const s={data:t,expiresAt:Date.now()+a};if(l.set(e,s),typeof window<"u")try{window.sessionStorage.setItem(e,JSON.stringify(s))}catch{}},I=()=>{if(l.delete(c),typeof window<"u")try{window.sessionStorage.removeItem(c)}catch{}},G=()=>{if(l.delete(i),typeof window<"u")try{window.sessionStorage.removeItem(i)}catch{}},C=(e,t)=>{if(u.has(e))return u.get(e);const a=Promise.resolve().then(t).finally(()=>{u.delete(e)});return u.set(e,a),a},R=async({forceRefresh:e=!1}={})=>{if(!e){const t=h(c);if(t)return t}return C(c,async()=>{const{data:t,error:a}=await m(p.from("products").select(_).eq("is_active",!0).order("created_at",{ascending:!1}));if(a)throw a;const s=t||[];return y(c,s),s})},T=async(e,{isUuid:t=!1}={})=>{let a=p.from("products").select(_);a=t?a.eq("id",e):a.eq("slug",e);const{data:s,error:n}=await m(a.single());if(n)throw n;return s},E=(e="")=>{const t=String(e).split(".").pop()?.toLowerCase();return v.has(t)},q=async({forceRefresh:e=!1}={})=>{if(!e){const t=h(i);if(t)return t}return C(i,async()=>{let a=0;const s=[];for(;;){const{data:r,error:o}=await m(p.storage.from(f).list(g,{limit:100,offset:a,sortBy:{column:"created_at",order:"desc"}}));if(o)throw o;const d=r||[];if(s.push(...d),d.length<100)break;a+=100}const n=s.filter(r=>r.name&&E(r.name)).map(r=>{const o=`${g}/${r.name}`,{data:d}=p.storage.from(f).getPublicUrl(o);return{id:r.id||o,name:r.name,path:o,url:d.publicUrl,createdAt:r.created_at||r.updated_at||null,updatedAt:r.updated_at||r.created_at||null}}),w=S(n);return y(i,w),w})};export{q as a,T as b,I as c,R as f,G as i};
