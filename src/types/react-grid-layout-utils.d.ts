declare module 'react-grid-layout/build/utils' {
  import type { DashboardGridItem } from '@/components/dashboard/types';

  export function compact(layout: DashboardGridItem[], type: 'vertical', cols: number): DashboardGridItem[];
}
