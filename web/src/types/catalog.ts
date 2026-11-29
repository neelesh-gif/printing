export interface ProductType {
  id: string;
  name: string;
  tag: string;
  image: string;
  from_rate: string;
  highlights: string[];
  sheet_label: string;
  default_material: string;
  default_size: string;
  default_binding: string;
  default_color: string;
  default_sides: string;
}

export interface MaterialOption {
  id: string;
  name: string;
  gsm?: string;
  tag: string;
  addon_per_sheet: number;
}

export interface SizeOption {
  id: string;
  name: string;
  tag: string;
  multiplier: number;
}

export interface BindingOption {
  id: string;
  name: string;
  tag: string;
  fee: number;
}

export interface ColorModeOption {
  id: string;
  name: string;
  base_rate: number;
}

export interface PrintSideOption {
  id: string;
  name: string;
  multiplier: number;
}

export interface DeliveryModeOption {
  id: string;
  name: string;
  fee: number;
  free_over: number | null;
  tracking_info: string;
}

export interface PaymentMethodOption {
  id: string;
  name: string;
  subtitle: string;
  instructions: string;
  badge: string;
  advance_pct: number;
}

export interface AvatarOption {
  id: string;
  label: string;
  url: string;
}

export interface CatalogResponse {
  product_types: ProductType[];
  materials: MaterialOption[];
  sizes: SizeOption[];
  bindings: BindingOption[];
  color_modes: ColorModeOption[];
  print_sides: PrintSideOption[];
  delivery_modes: DeliveryModeOption[];
  payment_methods: PaymentMethodOption[];
  states_cities: Record<string, string[]>;
  avatars: AvatarOption[];
  online_advance_channels: string[];
  support: {
    business_name?: string;
    business_type?: string;
    email: string;
    tracking_note: string;
    hours: string;
    address: string;
    gst_note?: string;
  };
  gst_rate: number;
  min_sheets: number;
  max_sheets: number;
  currency: string;
  currency_symbol: string;
}

export interface CostBreakdown {
  currency: string;
  currency_symbol: string;
  product_type_name: string;
  sheets: number;
  material_name: string;
  size_name: string;
  binding_name: string;
  color_mode_name: string;
  print_side_name: string;
  delivery_mode_name: string;
  tracking_info: string;
  per_sheet_rate: number;
  printing_cost: number;
  binding_cost: number;
  print_subtotal: number;
  gst_rate_pct: number;
  gst_amount: number;
  delivery_fee: number;
  total_cost: number;
}

export interface PrintOrder {
  id: string;
  created_at: string;
  updated_at: string;
  status: string;
  product_type_id: string;
  product_type_name: string;
  sheets: number;
  material_id: string;
  material_name: string;
  size_id: string;
  size_name: string;
  binding_id: string;
  binding_name: string;
  color_mode_id: string;
  color_mode_name: string;
  print_side_id: string;
  print_side_name: string;
  delivery_mode_id: string;
  delivery_mode_name: string;
  document_original_name: string;
  document_size_bytes: number;
  document_content_type: string;
  custom_instructions: string;
  customer_name: string;
  customer_phone: string;
  customer_email: string;
  address_line: string;
  city: string;
  state: string;
  postal_code: string;
  estimated_cost: number;
  cost_breakdown: CostBreakdown;
  payment_method_id: string;
  payment_method_name: string;
  payment_status: string;
  payment_completed: boolean;
  paid_amount: number;
  balance_on_delivery: number;
  payment_txn_ref: string;
  receipt_number: string;
  online_advance_channel: string;
  admin_notes?: string;
}

export interface CustomerProfile {
  id: string;
  name: string;
  phone: string;
  email: string;
  avatar_url: string;
  email_unsubscribed?: boolean;
  marketing_opt_in?: boolean;
}

export interface PrivacyDeletionRequest {
  id: string;
  created_at: string;
  updated_at: string;
  request_type: string;
  customer_id: string;
  order_id: string;
  requester_name: string;
  requester_email: string;
  reason: string;
  status: string;
}

export interface SupportTicket {
  id: string;
  created_at: string;
  name: string;
  phone?: string;
  email?: string;
  topic: string;
  message: string;
  status: string;
}

export interface FeedbackEntry {
  id: string;
  created_at: string;
  name: string;
  email?: string;
  rating: number;
  category: string;
  message: string;
}
