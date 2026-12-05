import { BestSellers } from '@/components/home/best-sellers';
import { CategoryBar } from '@/components/home/category-bar';
import { Hero } from '@/components/home/hero';
import { NewArrivals } from '@/components/home/new-arrivals';
import { fetchBestSellers, fetchCategories, fetchProducts } from '@/features/catalogue/api';
import { getHeroCampaigns } from '@/features/homepage/get-campaigns';

export default async function HomePage() {
  const [campaigns, categories, newArrivals, bestSellers] = await Promise.all([
    getHeroCampaigns(),
    fetchCategories(),
    fetchProducts({ sort: 'newest', pageSize: 5 }),
    fetchBestSellers(),
  ]);

  return (
    <>
      <Hero campaigns={campaigns} />
      <CategoryBar categories={categories} />
      <NewArrivals products={newArrivals.items} />
      <BestSellers products={bestSellers} />
    </>
  );
}
