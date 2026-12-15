import { BestSellers } from '@/components/home/best-sellers';
import { BrandStory } from '@/components/home/brand-story';
import { CategoryBar } from '@/components/home/category-bar';
import { FeaturedCollections } from '@/components/home/featured-collections';
import { Hero } from '@/components/home/hero';
import { NewArrivals } from '@/components/home/new-arrivals';
import { NewsletterSection } from '@/components/home/newsletter-section';
import { PromoBanner } from '@/components/home/promo-banner';
import { TrustStrip } from '@/components/home/trust-strip';
import {
  fetchBestSellers,
  fetchFeaturedCoupon,
  fetchProducts,
  fetchShopCategories,
} from '@/features/catalogue/api';
import { previewCollection } from '@/features/catalogue/collection-preview';
import { getBannerPhotos } from '@/features/homepage/get-banner';
import { getHeroCampaigns } from '@/features/homepage/get-campaigns';

/** How many of the newest pieces the homepage shows. */
const NEW_ARRIVALS = 4;

/** How many collections the homepage shows; the rest are a click away. */
const FEATURED_COLLECTIONS = 4;

export default async function HomePage() {
  const [campaigns, photos, categories, newArrivals, bestSellers, offer] = await Promise.all([
    getHeroCampaigns(),
    getBannerPhotos(),
    fetchShopCategories(),
    // More than are shown, so sold-out pieces can be passed over.
    fetchProducts({ sort: 'newest', pageSize: NEW_ARRIVALS * 3 }),
    fetchBestSellers(),
    fetchFeaturedCoupon(),
  ]);

  // Categories come back in the dashboard's order; the first few lead.
  const collections = await Promise.all(
    categories.slice(0, FEATURED_COLLECTIONS).map(previewCollection),
  );

  return (
    <>
      <Hero campaigns={campaigns} photos={photos} />
      <NewArrivals
        products={newArrivals.items.filter((product) => product.inStock).slice(0, NEW_ARRIVALS)}
      />
      <CategoryBar categories={categories} />
      <BestSellers products={bestSellers} />
      <FeaturedCollections collections={collections} />
      <PromoBanner coupon={offer} />
      <BrandStory />
      <TrustStrip />
      <NewsletterSection />
    </>
  );
}
