import { CategoryBar } from '@/components/home/category-bar';
import { Hero } from '@/components/home/hero';
import { NewArrivals } from '@/components/home/new-arrivals';

export default function HomePage() {
  return (
    <>
      <Hero />
      <CategoryBar />
      <NewArrivals />
    </>
  );
}
