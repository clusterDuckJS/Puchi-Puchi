import{aa as n}from"./index-BV-7Byul.js";const u="puchi-wishlist-updated",w="puchi-wishlist:",d=t=>{const i=[t?.code,t?.message,t?.details,t?.hint].filter(Boolean).join(" ").toLowerCase();return i.includes("wishlists")&&(i.includes("schema cache")||i.includes("does not exist")||i.includes("relation"))},f=t=>{if(typeof window>"u"||!t)return[];try{const i=window.localStorage.getItem(`${w}${t}`),s=i?JSON.parse(i):[];return Array.isArray(s)?s.filter(Boolean):[]}catch{return[]}},p=(t,i)=>{if(!(typeof window>"u"||!t))try{window.localStorage.setItem(`${w}${t}`,JSON.stringify(i))}catch{}},l=()=>{typeof window<"u"&&window.dispatchEvent(new Event(u))},_=async({userId:t,productId:i})=>{if(!t||!i)return!1;const{data:s,error:e}=await n.from("wishlists").select("id").eq("user_id",t).eq("product_id",i).maybeSingle();if(e){if(d(e))return f(t).includes(i);throw e}return!!s?.id},g=async({userId:t,productId:i})=>{if(!t)throw new Error("Please log in to save items to your wishlist.");if(!i)throw new Error("Product is missing.");const{data:s,error:e}=await n.from("wishlists").select("id").eq("user_id",t).eq("product_id",i).maybeSingle();if(e){if(d(e)){const r=f(t),c=r.includes(i),o=c?r.filter(h=>h!==i):[i,...r];return p(t,o),l(),!c}throw e}if(s?.id){const{error:r}=await n.from("wishlists").delete().eq("id",s.id).eq("user_id",t);if(r)throw r;return l(),!1}const{error:a}=await n.from("wishlists").insert({user_id:t,product_id:i});if(a)throw a;return l(),!0},y=async t=>{if(!t)return[];const{data:i,error:s}=await n.from("wishlists").select(`
      id,
      product_id,
      created_at,
      products (
        *,
        product_variants (
          *
        )
      )
    `).eq("user_id",t).order("created_at",{ascending:!1});if(s){if(d(s)){const e=f(t);if(e.length===0)return[];const{data:a,error:r}=await n.from("products").select(`
          *,
          product_variants (
            *
          )
        `).eq("is_active",!0).in("id",e);if(r)throw r;const c=new Map((a||[]).map(o=>[o.id,o]));return e.map(o=>c.get(o)).filter(Boolean)}throw s}return(i||[]).map(e=>e.products).filter(e=>e&&e.is_active!==!1)};export{u as W,y as f,_ as i,g as t};
