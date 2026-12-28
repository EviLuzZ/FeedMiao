import { useCallback, useRef, useState } from 'react';
import { loadAmazonProducts, type AmazonProduct } from '../lib/amazon';
import { commitStateUpdate } from '../lib/committedState';

/** Serialize product writes even when React batches rendering, so price-drop events are never deferred or replayed. */
export function useAmazonProductsState() {
  const [products, publish] = useState(loadAmazonProducts);
  const ref = useRef(products);
  const write = useCallback((update: AmazonProduct[] | ((previous: AmazonProduct[]) => AmazonProduct[])) => {
    commitStateUpdate(ref, update, publish);
  }, []);
  return { products, write, ref };
}
