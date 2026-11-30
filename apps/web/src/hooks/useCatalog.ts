"use client";

import { useState, useEffect, useCallback } from "react";
import { Category, Product } from "@/types/catalog";
import { CATEGORIES as FALLBACK_CATEGORIES, PRODUCTS as FALLBACK_PRODUCTS } from "@/data/products";
import { fetchCatalog } from "@/services/catalogApi";

export interface UseCatalogResult {
  products: Product[];
  categories: Category[];
  isLoading: boolean;
  isLive: boolean;
  refresh: () => Promise<void>;
}

export function useCatalog(): UseCatalogResult {
  const [products, setProducts] = useState<Product[]>(FALLBACK_PRODUCTS);
  const [categories, setCategories] = useState<Category[]>(FALLBACK_CATEGORIES);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isLive, setIsLive] = useState<boolean>(false);

  const loadCatalog = useCallback(async () => {
    setIsLoading(true);
    try {
      const result = await fetchCatalog();
      setProducts(result.products);
      setCategories(result.categories);
      setIsLive(result.isLive);
    } catch {
      // Fallback already handled inside fetchCatalog
      setIsLive(false);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  return {
    products,
    categories,
    isLoading,
    isLive,
    refresh: loadCatalog,
  };
}
