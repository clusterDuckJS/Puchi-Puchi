import{a9 as i,aC as m,bS as C}from"./index-BdP-9hvM.js";const u="puchi-catalog-cache-v1",d="puchi-gallery-cache-v2",h="puchi-review-summaries-v1",S="puchi-recent-reviews-v1",A=300*1e3,R=15*1e3,v="site-assets",E="gallery",b=new Set(["avif","gif","jpeg","jpg","png","webp"]),l=new Map,p=new Map,y=`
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
`,f=a=>{const e=Date.now(),s=l.get(a);if(s&&s.expiresAt>e)return s.data;if(typeof window>"u")return null;try{const t=window.sessionStorage.getItem(a);if(!t)return null;const n=JSON.parse(t);return!n||n.expiresAt<=e?(window.sessionStorage.removeItem(a),null):(l.set(a,n),n.data)}catch{return null}},w=(a,e,s=A)=>{const t={data:e,expiresAt:Date.now()+s};if(l.set(a,t),typeof window<"u")try{window.sessionStorage.setItem(a,JSON.stringify(t))}catch{}},T=()=>{if(l.delete(u),typeof window<"u")try{window.sessionStorage.removeItem(u)}catch{}},q=()=>{if(l.delete(d),typeof window<"u")try{window.sessionStorage.removeItem(d)}catch{}},g=(a,e)=>{if(p.has(a))return p.get(a);const s=Promise.resolve().then(e).finally(()=>{p.delete(a)});return p.set(a,s),s},G=async({forceRefresh:a=!1}={})=>{if(!a){const e=f(u);if(e)return e}return g(u,async()=>{const{data:e,error:s}=await m(i.from("products").select(y).eq("is_active",!0).order("created_at",{ascending:!1}));if(s)throw s;const t=e||[];return w(u,t),t})},M=async(a,{isUuid:e=!1,includeInactive:s=!1}={})=>{let t=i.from("products").select(y);s||(t=t.eq("is_active",!0)),t=e?t.eq("id",a):t.eq("slug",a);const{data:n,error:c}=await m(t.single());if(c)throw c;return n},L=(a="")=>{const e=String(a).split(".").pop()?.toLowerCase();return b.has(e)},N=async({forceRefresh:a=!1}={})=>{if(!a){const e=f(d);if(e)return e}return g(d,async()=>{let s=0;const t=[];for(;;){const{data:r,error:o}=await m(i.storage.from(v).list(E,{limit:100,offset:s,sortBy:{column:"created_at",order:"desc"}}));if(o)throw o;const _=r||[];if(t.push(..._),_.length<100)break;s+=100}const n=t.filter(r=>r.name&&L(r.name)).map(r=>{const o=`${E}/${r.name}`,{data:_}=i.storage.from(v).getPublicUrl(o);return{id:r.id||o,name:r.name,path:o,url:_.publicUrl,createdAt:r.created_at||r.updated_at||null,updatedAt:r.updated_at||r.created_at||null}}),c=C(n);return w(d,c,R),c})},Y=async({forceRefresh:a=!1}={})=>{if(!a){const e=f(h);if(e)return e}return g(h,async()=>{try{const{data:e,error:s}=await m(i.from("reviews").select("product_id, rating").eq("is_approved",!0));if(s)throw s;const t={};(e||[]).forEach(c=>{const r=c?.product_id,o=Number(c?.rating);!r||!Number.isFinite(o)||o<=0||(t[r]||(t[r]={sum:0,count:0}),t[r].sum+=o,t[r].count+=1)});const n={};return Object.entries(t).forEach(([c,r])=>{n[c]={count:r.count,average:r.sum/r.count}}),w(h,n),n}catch(e){return console.warn("Review summaries unavailable:",e?.message||e),{}}})},x=async({limit:a=3,forceRefresh:e=!1}={})=>{const s=Math.max(1,Math.min(12,Number(a)||3)),t=`${S}:${s}`;if(!e){const n=f(t);if(n)return n}return g(t,async()=>{try{const{data:n,error:c}=await m(i.from("reviews").select("id, product_id, product_name, reviewer_first_name, place, rating, review_text, review_image_url, review_date, created_at").eq("is_approved",!0).order("review_date",{ascending:!1}).order("created_at",{ascending:!1}).limit(s));if(c)throw c;const r=n||[];return w(t,r),r}catch(n){return console.warn("Recent reviews unavailable:",n?.message||n),[]}})};export{Y as a,x as b,N as c,M as d,T as e,G as f,q as i};
