import { useCallback, useEffect, useState } from "react";
import { getCurrentUserId } from "./cart";
import { supabase } from "./supabase";
import { fetchWishlistedProductIds, toggleWishlistProduct, WISHLIST_UPDATED_EVENT } from "./wishlist";

export function useWishlistIds() {
  const [wishlistIds, setWishlistIds] = useState(() => new Set());
  const [authPromptOpen, setAuthPromptOpen] = useState(false);
  const [wishlistNotice, setWishlistNotice] = useState("");

  const refresh = useCallback(async (userIdOverride) => {
    try {
      const userId = userIdOverride !== undefined ? userIdOverride : await getCurrentUserId();
      if (!userId) {
        setWishlistIds(new Set());
        return;
      }

      const ids = await fetchWishlistedProductIds(userId);
      setWishlistIds(new Set(ids));
    } catch (error) {
      console.warn("Wishlist load error:", error?.message || error);
    }
  }, []);

  useEffect(() => {
    let isCurrent = true;

    const loadInitial = async (userIdOverride) => {
      try {
        const userId = userIdOverride !== undefined ? userIdOverride : await getCurrentUserId();
        if (!isCurrent) return;
        if (!userId) {
          setWishlistIds(new Set());
          return;
        }

        const ids = await fetchWishlistedProductIds(userId);
        if (isCurrent) {
          setWishlistIds(new Set(ids));
        }
      } catch (error) {
        console.warn("Wishlist load error:", error?.message || error);
      }
    };

    void loadInitial();

    const handleUpdated = () => {
      void loadInitial();
    };

    window.addEventListener(WISHLIST_UPDATED_EVENT, handleUpdated);
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      void loadInitial(session?.user?.id || null);
    });

    return () => {
      isCurrent = false;
      window.removeEventListener(WISHLIST_UPDATED_EVENT, handleUpdated);
      listener.subscription.unsubscribe();
    };
  }, []);

  const toggleProduct = useCallback(async (product) => {
    if (!product?.id) return false;
    setWishlistNotice("");

    try {
      const userId = await getCurrentUserId();
      if (!userId) {
        setAuthPromptOpen(true);
        return false;
      }

      const nextState = await toggleWishlistProduct({ userId, productId: product.id });
      setWishlistIds((current) => {
        const next = new Set(current);
        if (nextState) next.add(product.id);
        else next.delete(product.id);
        return next;
      });
      setWishlistNotice(nextState ? `Saved "${product.name}" to your wishlist.` : `Removed "${product.name}" from your wishlist.`);
      return nextState;
    } catch (error) {
      setWishlistNotice(error?.message || "Could not update wishlist right now.");
      return false;
    }
  }, []);

  return {
    wishlistIds,
    toggleProduct,
    authPromptOpen,
    setAuthPromptOpen,
    wishlistNotice,
    setWishlistNotice,
    refreshWishlist: refresh,
  };
}
