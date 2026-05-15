export type FillLevel = 'empty' | 'partial' | 'full';

export interface Location {
  id: string;
  name: string;
  created_by: string;
  created_at: string;
}

export interface BinItem {
  id: string;
  bin_id: string;
  name: string;
  quantity: number;
  created_at: string;
}

export interface Bin {
  id: string;
  name: string;
  location_id: string | null;
  description: string | null;
  fill_level: FillLevel;
  is_heavy: boolean;
  image_url: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  location?: Location;
  bin_items?: BinItem[];
}
