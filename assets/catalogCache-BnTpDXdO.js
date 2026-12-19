import{X as o,ak as m,bw as C}from"./index-CSyDMZ9q.js";const u="puchi-catalog-cache-v1",d="puchi-gallery-cache-v1",h="puchi-review-summaries-v1",S="puchi-recent-reviews-v1",A=300*1e3,v="site-assets",E="gallery",b=new Set(["avif","gif","jpeg","jpg","png","webp"]),l=new Map,f=new Map,y=`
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
`,w=a=>{const e=Date.now(),s=l.get(a);if(s&&s.expiresAt>e)return s.data;if(typeof window>"u")return null;try{const t=window.sessionStorage.getItem(a);if(!t)return null;const n=JSON.parse(t);return!n||n.expiresAt<=e?(window.sessionStorage.removeItem(a),null):(l.set(a,n),n.data)}catch{return null}},_=(a,e,s=A)=>{const t={data:e,expiresAt:Date.now()+s};if(l.set(a,t),typeof window<"u")try{window.sessionStorage.setItem(a,JSON.stringify(t))}catch{}},L=()=>{if(l.delete(u),typeof window<"u")try{window.sessionStorage.removeItem(u)}catch{}},q=()=>{if(l.delete(d),typeof window<"u")try{window.sessionStorage.removeItem(d)}catch{}},g=(a,e)=>{if(f.has(a))return f.get(a);const s=Promise.resolve().then(e).finally(()=>{f.delete(a)});return f.set(a,s),s},G=async({forceRefresh:a=!1}={})=>{if(!a){const e=w(u);if(e)return e}return g(u,async()=>{const{data:e,error:s}=await m(o.from("products").select(y).eq("is_active",!0).order("created_at",{ascending:!1}));if(s)throw s;const t=e||[];return _(u,t),t})},M=async(a,{isUuid:e=!1,includeInactive:s=!1}={})=>{let t=o.from("products").select(y);s||(t=t.eq("is_active",!0)),t=e?t.eq("id",a):t.eq("slug",a);const{data:n,error:c}=await m(t.single());if(c)throw c;return n},R=(a="")=>{const e=String(a).split(".").pop()?.toLowerCase();return b.has(e)},N=async({forceRefresh:a=!1}={})=>{if(!a){const e=w(d);if(e)return e}return g(d,async()=>{let s=0;const t=[];for(;;){const{data:r,error:i}=await m(o.storage.from(v).list(E,{limit:100,offset:s,sortBy:{column:"created_at",order:"desc"}}));if(i)throw i;const p=r||[];if(t.push(...p),p.length<100)break;s+=100}const n=t.filter(r=>r.name&&R(r.name)).map(r=>{const i=`${E}/${r.name}`,{data:p}=o.storage.from(v).getPublicUrl(i);return{id:r.id||i,name:r.name,path:i,url:p.publicUrl,createdAt:r.created_at||r.updated_at||null,updatedAt:r.updated_at||r.created_at||null}}),c=C(n);return _(d,c),c})},T=async({forceRefresh:a=!1}={})=>{if(!a){const e=w(h);if(e)return e}return g(h,async()=>{try{const{data:e,error:s}=await m(o.from("reviews").select("product_id, rating").eq("is_approved",!0));if(s)throw s;const t={};(e||[]).forEach(c=>{const r=c?.product_id,i=Number(c?.rating);!r||!Number.isFinite(i)||i<=0||(t[r]||(t[r]={sum:0,count:0}),t[r].sum+=i,t[r].count+=1)});const n={};return Object.entries(t).forEach(([c,r])=>{n[c]={count:r.count,average:r.sum/r.count}}),_(h,n),n}catch(e){return console.warn("Review summaries unavailable:",e?.message||e),{}}})},x=async({limit:a=3,forceRefresh:e=!1}={})=>{const s=Math.max(1,Math.min(12,Number(a)||3)),t=`${S}:${s}`;if(!e){const n=w(t);if(n)return n}return g(t,async()=>{try{const{data:n,error:c}=await m(o.from("reviews").select("id, product_id, product_name, reviewer_first_name, place, rating, review_text, review_image_url, review_date, created_at").eq("is_approved",!0).order("review_date",{ascending:!1}).order("created_at",{ascending:!1}).limit(s));if(c)throw c;const r=n||[];return _(t,r),r}catch(n){return console.warn("Recent reviews unavailable:",n?.message||n),[]}})};export{T as a,x as b,N as c,M as d,L as e,G as f,q as i};
