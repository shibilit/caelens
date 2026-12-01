import { CategoryBar } from '@/components/home/category-bar';
import { Hero } from '@/components/home/hero';
import { NewArrivals } from '@/components/home/new-arrivals';
import { getHeroComposition } from '@/features/homepage/get-hero-composition';

export default async function HomePage() {
  const { backdrop, garment } = await getHeroComposition();

  return (
    <>
      <Hero backdrop={backdrop} garment={garment} />
      <CategoryBar />
      <NewArrivals />
    </>
  );
}
