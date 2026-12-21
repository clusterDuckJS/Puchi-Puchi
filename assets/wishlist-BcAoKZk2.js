import{a9 as o}from"./index-BdP-9hvM.js";const h="puchi-wishlist-updated",w="puchi-wishlist:",l=t=>{const i=[t?.code,t?.message,t?.details,t?.hint].filter(Boolean).join(" ").toLowerCase();return i.includes("wishlists")&&(i.includes("schema cache")||i.includes("does not exist")||i.includes("relation"))},d=t=>{if(typeof window>"u"||!t)return[];try{const i=window.localStorage.getItem(`${w}${t}`),s=i?JSON.parse(i):[];return Array.isArray(s)?s.filter(Boolean):[]}catch{return[]}},p=(t,i)=>{if(!(typeof window>"u"||!t))try{window.localStorage.setItem(`${w}${t}`,JSON.stringify(i))}catch{}},f=()=>{typeof window<"u"&&window.dispatchEvent(new Event(h))},_=async({userId:t,productId:i})=>{if(!t||!i)return!1;const{data:s,error:e}=await o.from("wishlists").select("id").eq("user_id",t).eq("product_id",i).maybeSingle();if(e){if(l(e))return d(t).includes(i);throw e}return!!s?.id},y=async({userId:t,productId:i})=>{if(!t)throw new Error("Please log in to save items to your wishlist.");if(!i)throw new Error("Product is missing.");const{data:s,error:e}=await o.from("wishlists").select("id").eq("user_id",t).eq("product_id",i).maybeSingle();if(e){if(l(e)){const r=d(t),c=r.includes(i),n=c?r.filter(u=>u!==i):[i,...r];return p(t,n),f(),!c}throw e}if(s?.id){const{error:r}=await o.from("wishlists").delete().eq("id",s.id).eq("user_id",t);if(r)throw r;return f(),!1}const{error:a}=await o.from("wishlists").insert({user_id:t,product_id:i});if(a)throw a;return f(),!0},g=async t=>{if(!t)return[];const{data:i,error:s}=await o.from("wishlists").select(`
      id,
      product_id,
      created_at,
      products (
        *,
        product_variants (
          *
        )
      )
    `).eq("user_id",t).order("created_at",{ascending:!1});if(s){if(l(s)){const e=d(t);if(e.length===0)return[];const{data:a,error:r}=await o.from("products").select(`
          *,
          product_variants (
            *
          )
        `).eq("is_active",!0).in("id",e);if(r)throw r;const c=new Map((a||[]).map(n=>[n.id,n]));return e.map(n=>c.get(n)).filter(Boolean)}throw s}return(i||[]).map(e=>e.products).filter(e=>e&&e.is_active!==!1)},E=async t=>{if(!t)return[];const{data:i,error:s}=await o.from("wishlists").select("product_id").eq("user_id",t);if(s){if(l(s))return d(t);throw s}return(i||[]).map(e=>e.product_id).filter(Boolean)};export{h as W,g as a,E as f,_ as i,y as t};
