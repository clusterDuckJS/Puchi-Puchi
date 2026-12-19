import{Q as m,ab as w,bm as S}from"./index-YxopSChP.js";const i="puchi-catalog-cache-v1",l="puchi-gallery-cache-v1",v=300*1e3,f="site-assets",_="gallery",A=new Set(["avif","gif","jpeg","jpg","png","webp"]),d=new Map,p=new Map,g=`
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
  add_ons,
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
`,h=e=>{const t=Date.now(),s=d.get(e);if(s&&s.expiresAt>t)return s.data;if(typeof window>"u")return null;try{const a=window.sessionStorage.getItem(e);if(!a)return null;const n=JSON.parse(a);return!n||n.expiresAt<=t?(window.sessionStorage.removeItem(e),null):(d.set(e,n),n.data)}catch{return null}},y=(e,t,s=v)=>{const a={data:t,expiresAt:Date.now()+s};if(d.set(e,a),typeof window<"u")try{window.sessionStorage.setItem(e,JSON.stringify(a))}catch{}},L=()=>{if(d.delete(i),typeof window<"u")try{window.sessionStorage.removeItem(i)}catch{}},I=()=>{if(d.delete(l),typeof window<"u")try{window.sessionStorage.removeItem(l)}catch{}},C=(e,t)=>{if(p.has(e))return p.get(e);const s=Promise.resolve().then(t).finally(()=>{p.delete(e)});return p.set(e,s),s},G=async({forceRefresh:e=!1}={})=>{if(!e){const t=h(i);if(t)return t}return C(i,async()=>{const{data:t,error:s}=await w(m.from("products").select(g).eq("is_active",!0).order("created_at",{ascending:!1}));if(s)throw s;const a=t||[];return y(i,a),a})},q=async(e,{isUuid:t=!1,includeInactive:s=!1}={})=>{let a=m.from("products").select(g);s||(a=a.eq("is_active",!0)),a=t?a.eq("id",e):a.eq("slug",e);const{data:n,error:c}=await w(a.single());if(c)throw c;return n},E=(e="")=>{const t=String(e).split(".").pop()?.toLowerCase();return A.has(t)},R=async({forceRefresh:e=!1}={})=>{if(!e){const t=h(l);if(t)return t}return C(l,async()=>{let s=0;const a=[];for(;;){const{data:r,error:o}=await w(m.storage.from(f).list(_,{limit:100,offset:s,sortBy:{column:"created_at",order:"desc"}}));if(o)throw o;const u=r||[];if(a.push(...u),u.length<100)break;s+=100}const n=a.filter(r=>r.name&&E(r.name)).map(r=>{const o=`${_}/${r.name}`,{data:u}=m.storage.from(f).getPublicUrl(o);return{id:r.id||o,name:r.name,path:o,url:u.publicUrl,createdAt:r.created_at||r.updated_at||null,updatedAt:r.updated_at||r.created_at||null}}),c=S(n);return y(l,c),c})};export{R as a,q as b,L as c,G as f,I as i};
