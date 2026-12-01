import { CategoryBar } from '@/components/home/category-bar';
import { Hero } from '@/components/home/hero';
import { NewArrivals } from '@/components/home/new-arrivals';
import { fetchCategories, fetchProducts } from '@/features/catalogue/api';
import { getHeroComposition } from '@/features/homepage/get-hero-composition';

export default async function HomePage() {
  const [{ backdrop, garment }, categories, newArrivals] = await Promise.all([
    getHeroComposition(),
    fetchCategories(),
    fetchProducts({ sort: 'newest', pageSize: 5 }),
  ]);

  return (
    <>
      <Hero backdrop={backdrop} garment={garment} />
      <CategoryBar categories={categories} />
      <NewArrivals products={newArrivals.items} />
    </>
  );
}
