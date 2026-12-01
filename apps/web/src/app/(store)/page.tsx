import { CategoryBar } from '@/components/home/category-bar';
import { Hero } from '@/components/home/hero';
import { NewArrivals } from '@/components/home/new-arrivals';
import { getActiveBackdrop } from '@/features/homepage/get-active-backdrop';

export default async function HomePage() {
  const backdrop = await getActiveBackdrop();

  return (
    <>
      <Hero backdrop={backdrop} />
      <CategoryBar />
      <NewArrivals />
    </>
  );
}
