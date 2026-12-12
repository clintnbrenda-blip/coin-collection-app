// Hand-written to match supabase/migrations/0001_init.sql and 0002_storage.sql.
// Once the Supabase project is live, regenerate the source of truth with:
//   npx supabase gen types typescript --project-id <ref> > src/lib/supabase/types.ts
// and reconcile any drift against this file.

export type Role = "owner" | "employee";
export type MachineType = "washer" | "dryer";
// Frozen at submit time — a complete, self-contained record of exactly what
// the checklist looked like and what was checked, independent of whatever
// checklist_items looks like now or in the future (items can be edited,
// retired, or deleted with zero effect on any entry already submitted).
export interface ChecklistItemSnapshot {
  section: string;
  text: string;
  checked: boolean;
}
export type ChangerCounter = "lcd_left" | "lcd_right" | "red";
export type PhotoKind =
  | "deposit_slip"
  | "coin_collection_sheet"
  | "coin_balance_sheet"
  | "other";

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string;
          role: Role;
          active: boolean;
          created_at: string;
        };
        Insert: {
          id: string;
          full_name: string;
          role?: Role;
          active?: boolean;
        };
        Update: Partial<{
          full_name: string;
          role: Role;
          active: boolean;
        }>;
        Relationships: [];
      };
      locations: {
        Row: { id: string; name: string; created_at: string };
        Insert: { name: string };
        Update: Partial<{ name: string }>;
        Relationships: [];
      };
      machine_groups: {
        Row: {
          id: string;
          location_id: string;
          name: string;
          type: MachineType;
          qty: number;
          price: number;
          store_numbers: string | null;
          display_order: number;
          active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          location_id: string;
          name: string;
          type: MachineType;
          qty: number;
          price: number;
          store_numbers?: string | null;
          display_order?: number;
          active?: boolean;
        };
        Update: Partial<{
          name: string;
          qty: number;
          price: number;
          store_numbers: string | null;
          display_order: number;
          active: boolean;
        }>;
        Relationships: [];
      };
      machine_group_price_history: {
        Row: {
          id: string;
          machine_group_id: string;
          price: number;
          effective_date: string;
          changed_by: string | null;
          changed_by_name: string;
          created_at: string;
        };
        Insert: {
          machine_group_id: string;
          price: number;
          effective_date: string;
          changed_by?: string | null;
          changed_by_name: string;
        };
        Update: Partial<{
          price: number;
          effective_date: string;
        }>;
        Relationships: [
          {
            foreignKeyName: "machine_group_price_history_machine_group_id_fkey";
            columns: ["machine_group_id"];
            isOneToOne: false;
            referencedRelation: "machine_groups";
            referencedColumns: ["id"];
          }
        ];
      };
      machine_group_audit_log: {
        Row: {
          id: string;
          machine_group_id: string | null;
          machine_group_name: string;
          action: "added" | "retired" | "reactivated" | "price_changed";
          details: Record<string, unknown>;
          changed_by: string | null;
          changed_by_name: string;
          created_at: string;
        };
        Insert: {
          machine_group_id?: string | null;
          machine_group_name: string;
          action: "added" | "retired" | "reactivated" | "price_changed";
          details?: Record<string, unknown>;
          changed_by?: string | null;
          changed_by_name: string;
        };
        Update: Partial<{
          details: Record<string, unknown>;
        }>;
        Relationships: [];
      };
      checklist_items: {
        Row: {
          id: string;
          location_id: string;
          key: string;
          section: string;
          text: string;
          display_order: number;
          active: boolean;
          created_at: string;
        };
        Insert: {
          location_id: string;
          key: string;
          section: string;
          text: string;
          display_order?: number;
          active?: boolean;
        };
        Update: Partial<{
          section: string;
          text: string;
          display_order: number;
          active: boolean;
        }>;
        Relationships: [];
      };
      collection_entries: {
        Row: {
          id: string;
          location_id: string;
          employee_id: string;
          date: string;
          days_since_last: number;
          total_income: number | null;
          avg_turns: number | null;
          income_per_day: number | null;
          created_at: string;
          edited_at: string | null;
        };
        Insert: {
          location_id: string;
          employee_id: string;
          date: string;
          days_since_last: number;
        };
        Update: Partial<{
          date: string;
          days_since_last: number;
          edited_at: string | null;
        }>;
        Relationships: [
          {
            foreignKeyName: "collection_entries_employee_id_fkey";
            columns: ["employee_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          }
        ];
      };
      entry_group_snapshots: {
        Row: {
          id: string;
          entry_id: string;
          machine_group_id: string;
          qty_at_time: number;
          price_at_time: number;
          quarters_collected: number;
          dollars: number | null;
          turns: number | null;
        };
        Insert: {
          entry_id: string;
          machine_group_id: string;
          qty_at_time: number;
          price_at_time: number;
          quarters_collected?: number;
        };
        Update: Partial<{ quarters_collected: number }>;
        Relationships: [
          {
            foreignKeyName: "entry_group_snapshots_machine_group_id_fkey";
            columns: ["machine_group_id"];
            isOneToOne: false;
            referencedRelation: "machine_groups";
            referencedColumns: ["id"];
          }
        ];
      };
      vending_machines: {
        Row: {
          id: string;
          location_id: string;
          name: string;
          display_order: number;
          active: boolean;
          created_at: string;
        };
        Insert: {
          location_id: string;
          name: string;
          display_order?: number;
          active?: boolean;
        };
        Update: Partial<{ name: string; display_order: number; active: boolean }>;
        Relationships: [];
      };
      vending_totals: {
        Row: {
          id: string;
          entry_id: string;
          vending_machine_id: string;
          cash_collected: number;
          quarters_collected: number;
          coins_collected: number;
        };
        Insert: {
          entry_id: string;
          vending_machine_id: string;
          cash_collected?: number;
          quarters_collected?: number;
        };
        Update: Partial<{ cash_collected: number; quarters_collected: number }>;
        Relationships: [
          {
            foreignKeyName: "vending_totals_vending_machine_id_fkey";
            columns: ["vending_machine_id"];
            isOneToOne: false;
            referencedRelation: "vending_machines";
            referencedColumns: ["id"];
          }
        ];
      };
      deposits: {
        Row: {
          entry_id: string;
          deposit_amount: number;
          deposit_slip_photo_path: string | null;
        };
        Insert: {
          entry_id: string;
          deposit_amount: number;
          deposit_slip_photo_path?: string | null;
        };
        Update: Partial<{
          deposit_amount: number;
          deposit_slip_photo_path: string | null;
        }>;
        Relationships: [];
      };
      checklist_completions: {
        Row: {
          entry_id: string;
          checked_items: string[];
          items_snapshot: ChecklistItemSnapshot[] | null;
          signed_by: string;
          signed_date: string;
        };
        Insert: {
          entry_id: string;
          checked_items: string[];
          items_snapshot?: ChecklistItemSnapshot[] | null;
          signed_by: string;
          signed_date: string;
        };
        Update: Partial<{
          checked_items: string[];
          items_snapshot: ChecklistItemSnapshot[] | null;
          signed_by: string;
          signed_date: string;
        }>;
        Relationships: [];
      };
      photos: {
        Row: {
          id: string;
          entry_id: string;
          storage_path: string;
          kind: PhotoKind;
          uploaded_at: string;
          check_note: string | null;
        };
        Insert: {
          entry_id: string;
          storage_path: string;
          kind: PhotoKind;
          check_note?: string | null;
        };
        Update: Partial<{ kind: PhotoKind; check_note: string | null }>;
        Relationships: [];
      };
      changer_readings: {
        Row: {
          id: string;
          entry_id: string;
          counter: ChangerCounter;
          value: number;
          source: "auto" | "owner";
          confident: boolean;
          updated_at: string;
        };
        Insert: {
          entry_id: string;
          counter: ChangerCounter;
          value: number;
          source?: "auto" | "owner";
          confident?: boolean;
          updated_at?: string;
        };
        Update: Partial<{
          value: number;
          source: "auto" | "owner";
          confident: boolean;
          updated_at: string;
        }>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      is_owner: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      entries_pending_deposit: {
        Args: Record<string, never>;
        Returns: { id: string; date: string }[];
      };
      last_entry_date: {
        Args: { p_location_id: string; p_before?: string | null };
        Returns: string | null;
      };
      record_changer_readings: {
        Args: {
          p_entry_id: string;
          p_readings: { counter: ChangerCounter; value: number; confident: boolean }[];
        };
        Returns: undefined;
      };
      entry_date_for_deposit: {
        Args: { p_entry_id: string };
        Returns: string | null;
      };
      correct_machine_group_price: {
        Args: {
          p_machine_group_id: string;
          p_new_price: number;
          p_effective_date: string;
          p_changed_by: string | null;
          p_changed_by_name: string;
        };
        Returns: { entries_corrected: number };
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
