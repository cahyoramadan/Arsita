export type UserRole = 'admin' | 'pic' | 'operator';

export interface User {
  id: number;
  username: string;
  full_name: string;
  role: UserRole;
  role_label: string;
  is_active: number | boolean;
  activity_count?: number;
  created_at?: string;
}

export interface NavSubcategory {
  id: number;
  category_id: number;
  name: string;
  is_default: number | boolean;
  sort_order: number;
  activity_count: number;
  item_count: number;
}

export interface NavCategory {
  id: number;
  code: string;
  name: string;
  icon_key: string;
  sort_order: number;
  subcategories: NavSubcategory[];
}

export interface PicContact {
  id: number;
  username?: string;
  full_name: string;
  role?: UserRole;
  role_label?: string;
  is_active: number | boolean;
  activity_count?: number;
  created_at?: string;
}

export interface ActivityPic {
  id: number;
  name: string;
  role?: UserRole;
  role_label?: string;
}

export interface ProgressInfo {
  status: 'lengkap' | 'proses' | 'belum';
  percent: number;
  required_total: number;
  required_done: number;
  required_missing: number;
  optional_total?: number;
  optional_done?: number;
}

export interface Activity {
  id: number;
  code: string;
  subcategory_id: number;
  subcategory_name: string;
  category_id: number;
  category_name: string;
  category_code?: string;
  name: string;
  activity_date: string;
  activity_end_date: string;
  location: string;
  notes: string;
  pic_user_id?: number;
  pic_contact_id?: number;
  pics: ActivityPic[];
  progress: ProgressInfo;
  merged_available: boolean;
  created_by_name?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface ReusedFromMeta {
  activity_id: number | null;
  activity_name: string;
  activity_code?: string;
  item_name?: string;
  subcategory_name?: string;
}

export interface UploadedDocument {
  id: number;
  file_name: string;
  size_bytes: number;
  page_count: number;
  updated_at: string;
  uploader?: string | null;
  source: 'pdf' | 'editor';
  reused_from?: ReusedFromMeta | null;
}

export type DocumentKind = 'wajib' | 'opsional';
export type DocumentFormat = 'pdf' | 'editor' | 'both';

export interface ChecklistItem {
  id: number;
  number: number;
  subcategory_id?: number;
  catalog_document_id?: number | null;
  name: string;
  description: string;
  kind: DocumentKind;
  format: DocumentFormat;
  storage_folder?: string;
  sort_order: number;
  uploaded: boolean;
  upload_count?: number;
  document: UploadedDocument | null;
}

export interface MergedInfo {
  available: boolean;
  file_name?: string;
  doc_count?: number;
  page_count?: number;
  size_bytes?: number;
  generated_at?: string;
  error?: string;
}

export interface ActivityPermissions {
  can_upload: boolean;
  can_delete_document: boolean;
  can_view_history: boolean;
  can_manage: boolean;
}

export interface ActivityDetail extends Activity {
  checklist: ChecklistItem[];
  merged: MergedInfo;
  permissions: ActivityPermissions;
  action?: string;
  merge_error?: string;
}

export interface HistoryEntry {
  id?: number;
  activity_id?: number | null;
  entity_type?: string;
  activity_name?: string;
  activity_code?: string;
  subcategory_name?: string;
  category_name?: string;
  item_id?: number | null;
  item_name: string;
  action: string;
  username: string | null;
  file_name: string | null;
  detail?: string;
  size_bytes: number | null;
  created_at: string;
}

export interface ReusableDocument {
  id: number;
  activity_id: number;
  activity_name: string;
  activity_code: string;
  activity_date: string;
  activity_end_date: string;
  category_id: number;
  category_name: string;
  subcategory_id: number;
  subcategory_name: string;
  item_name: string;
  file_name: string;
  size_bytes: number;
  page_count: number;
  source: 'pdf' | 'editor';
  same_document: boolean;
  reused_from?: ReusedFromMeta | null;
}

export interface CatalogDocument {
  id: number;
  name: string;
  description: string;
  kind: DocumentKind;
  format: DocumentFormat;
  storage_folder?: string;
  subcategory_count: number;
  upload_count?: number;
  created_at?: string;
  updated_at?: string;
}

export interface DashboardData {
  stats: {
    total: number;
    running: number;
    incomplete: number;
    complete: number;
  };
  incomplete: Activity[];
  complete: Activity[];
}

export interface SubcategoryInfo {
  id: number;
  name: string;
  is_default: number | boolean;
  category_id: number;
  category_name: string;
  category_code: string;
}

export interface EditorLayout {
  margin: 'normal' | 'narrow' | 'wide';
  paper: 'a4' | 'letter';
  orientation: 'portrait' | 'landscape';
}

export interface EditorDocumentPayload {
  content_html: string;
  layout: EditorLayout;
}
