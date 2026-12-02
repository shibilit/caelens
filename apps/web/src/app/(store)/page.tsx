import { CategoryBar } from '@/components/home/category-bar';
import { Hero } from '@/components/home/hero';
import { NewArrivals } from '@/components/home/new-arrivals';
import { fetchCategories, fetchProducts } from '@/features/catalogue/api';
import { getHeroCampaigns } from '@/features/homepage/get-campaigns';

export default async function HomePage() {
  const [campaigns, categories, newArrivals] = await Promise.all([
    getHeroCampaigns(),
    fetchCategories(),
    fetchProducts({ sort: 'newest', pageSize: 5 }),
  ]);

  return (
    <>
      <Hero campaigns={campaigns} />
      <CategoryBar categories={categories} />
      <NewArrivals products={newArrivals.items} />
    </>
  );
}
