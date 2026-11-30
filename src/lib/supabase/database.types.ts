export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18";
  };
  public: {
    Tables: {
      crm_access: {
        Row: {
          accepted_at: string | null;
          active: boolean;
          invited_at: string;
          record_id: string;
          role: string;
          user_id: string;
        };
        Insert: {
          accepted_at?: string | null;
          active?: boolean;
          invited_at?: string;
          record_id: string;
          role: string;
          user_id: string;
        };
        Update: {
          accepted_at?: string | null;
          active?: boolean;
          invited_at?: string;
          record_id?: string;
          role?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      crm_activities: {
        Row: {
          id: string;
          payload: Json;
          student_id: string;
        };
        Insert: {
          id: string;
          payload: Json;
          student_id: string;
        };
        Update: {
          id?: string;
          payload?: Json;
          student_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "crm_activities_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "crm_students";
            referencedColumns: ["id"];
          },
        ];
      };
      crm_admins: {
        Row: {
          id: string;
          payload: Json;
          seq: number;
          version: number;
        };
        Insert: {
          id: string;
          payload: Json;
          seq?: number;
          version?: number;
        };
        Update: {
          id?: string;
          payload?: Json;
          seq?: number;
          version?: number;
        };
        Relationships: [];
      };
      crm_assignments: {
        Row: {
          id: string;
          month: string;
          payload: Json;
          plan_id: string;
          seq: number;
          student_id: string;
          version: number;
        };
        Insert: {
          id: string;
          month?: string;
          payload: Json;
          plan_id?: string;
          seq?: number;
          student_id?: string;
          version?: number;
        };
        Update: {
          id?: string;
          month?: string;
          payload?: Json;
          plan_id?: string;
          seq?: number;
          student_id?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "crm_assignments_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "crm_plans";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "crm_assignments_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "crm_students";
            referencedColumns: ["id"];
          },
        ];
      };
      crm_bookings: {
        Row: {
          id: string;
          lesson_id: string;
          payload: Json;
          seq: number;
          student_id: string;
          version: number;
        };
        Insert: {
          id: string;
          lesson_id?: string;
          payload: Json;
          seq?: number;
          student_id?: string;
          version?: number;
        };
        Update: {
          id?: string;
          lesson_id?: string;
          payload?: Json;
          seq?: number;
          student_id?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "crm_bookings_lesson_id_fkey";
            columns: ["lesson_id"];
            isOneToOne: false;
            referencedRelation: "crm_lessons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "crm_bookings_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "crm_students";
            referencedColumns: ["id"];
          },
        ];
      };
      crm_chat_messages: {
        Row: {
          author_kind: string;
          author_record: string;
          author_user_id: string;
          body: string;
          client_id: string;
          created_at: string;
          id: string;
          photo_gallery: Json | null;
          photo_height: number | null;
          photo_path: string | null;
          photo_width: number | null;
          seq: number;
          student_id: string;
        };
        Insert: {
          author_kind: string;
          author_record: string;
          author_user_id: string;
          body: string;
          client_id: string;
          created_at?: string;
          id?: string;
          photo_gallery?: Json | null;
          photo_height?: number | null;
          photo_path?: string | null;
          photo_width?: number | null;
          seq: number;
          student_id: string;
        };
        Update: {
          author_kind?: string;
          author_record?: string;
          author_user_id?: string;
          body?: string;
          client_id?: string;
          created_at?: string;
          id?: string;
          photo_gallery?: Json | null;
          photo_height?: number | null;
          photo_path?: string | null;
          photo_width?: number | null;
          seq?: number;
          student_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "crm_chat_messages_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "crm_chat_threads";
            referencedColumns: ["student_id"];
          },
        ];
      };
      crm_chat_reads: {
        Row: {
          last_read_seq: number;
          reader_kind: string;
          student_id: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          last_read_seq?: number;
          reader_kind: string;
          student_id: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          last_read_seq?: number;
          reader_kind?: string;
          student_id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "crm_chat_reads_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "crm_chat_threads";
            referencedColumns: ["student_id"];
          },
        ];
      };
      crm_chat_threads: {
        Row: {
          created_at: string;
          last_message_at: string | null;
          last_seq: number;
          student_id: string;
        };
        Insert: {
          created_at?: string;
          last_message_at?: string | null;
          last_seq?: number;
          student_id: string;
        };
        Update: {
          created_at?: string;
          last_message_at?: string | null;
          last_seq?: number;
          student_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "crm_chat_threads_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: true;
            referencedRelation: "crm_students";
            referencedColumns: ["id"];
          },
        ];
      };
      crm_events: {
        Row: {
          id: string;
          payload: Json;
        };
        Insert: {
          id: string;
          payload: Json;
        };
        Update: {
          id?: string;
          payload?: Json;
        };
        Relationships: [];
      };
      crm_google_connections: {
        Row: {
          admin_id: string;
          calendar_id: string;
          calendar_name: string | null;
          connected_at: string;
          google_email: string;
          last_error: string | null;
          last_sync_at: string | null;
          refresh_token: string;
        };
        Insert: {
          admin_id: string;
          calendar_id?: string;
          calendar_name?: string | null;
          connected_at?: string;
          google_email: string;
          last_error?: string | null;
          last_sync_at?: string | null;
          refresh_token: string;
        };
        Update: {
          admin_id?: string;
          calendar_id?: string;
          calendar_name?: string | null;
          connected_at?: string;
          google_email?: string;
          last_error?: string | null;
          last_sync_at?: string | null;
          refresh_token?: string;
        };
        Relationships: [
          {
            foreignKeyName: "crm_google_connections_admin_id_fkey";
            columns: ["admin_id"];
            isOneToOne: true;
            referencedRelation: "crm_admins";
            referencedColumns: ["id"];
          },
        ];
      };
      crm_google_links: {
        Row: {
          admin_id: string;
          google_event_id: string;
          hash: string;
          ref: string;
        };
        Insert: {
          admin_id: string;
          google_event_id: string;
          hash: string;
          ref: string;
        };
        Update: {
          admin_id?: string;
          google_event_id?: string;
          hash?: string;
          ref?: string;
        };
        Relationships: [
          {
            foreignKeyName: "crm_google_links_admin_id_fkey";
            columns: ["admin_id"];
            isOneToOne: false;
            referencedRelation: "crm_google_connections";
            referencedColumns: ["admin_id"];
          },
        ];
      };
      crm_lessons: {
        Row: {
          id: string;
          payload: Json;
          seq: number;
          version: number;
        };
        Insert: {
          id: string;
          payload: Json;
          seq?: number;
          version?: number;
        };
        Update: {
          id?: string;
          payload?: Json;
          seq?: number;
          version?: number;
        };
        Relationships: [];
      };
      crm_meta: {
        Row: {
          id: number;
          revision: number;
          updated_at: string;
        };
        Insert: {
          id: number;
          revision?: number;
          updated_at?: string;
        };
        Update: {
          id?: number;
          revision?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      crm_notes: {
        Row: {
          id: string;
          payload: Json;
          student_id: string;
        };
        Insert: {
          id: string;
          payload: Json;
          student_id: string;
        };
        Update: {
          id?: string;
          payload?: Json;
          student_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "crm_notes_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "crm_students";
            referencedColumns: ["id"];
          },
        ];
      };
      crm_plans: {
        Row: {
          id: string;
          payload: Json;
          seq: number;
          version: number;
        };
        Insert: {
          id: string;
          payload: Json;
          seq?: number;
          version?: number;
        };
        Update: {
          id?: string;
          payload?: Json;
          seq?: number;
          version?: number;
        };
        Relationships: [];
      };
      crm_preferences: {
        Row: {
          payload: Json;
          user_id: string;
        };
        Insert: {
          payload?: Json;
          user_id: string;
        };
        Update: {
          payload?: Json;
          user_id?: string;
        };
        Relationships: [];
      };
      crm_properties: {
        Row: {
          id: string;
          payload: Json;
          seq: number;
          version: number;
        };
        Insert: {
          id: string;
          payload: Json;
          seq?: number;
          version?: number;
        };
        Update: {
          id?: string;
          payload?: Json;
          seq?: number;
          version?: number;
        };
        Relationships: [];
      };
      crm_property_values: {
        Row: {
          property_id: string;
          student_id: string;
          value: Json;
        };
        Insert: {
          property_id: string;
          student_id: string;
          value: Json;
        };
        Update: {
          property_id?: string;
          student_id?: string;
          value?: Json;
        };
        Relationships: [
          {
            foreignKeyName: "crm_property_values_property_id_fkey";
            columns: ["property_id"];
            isOneToOne: false;
            referencedRelation: "crm_properties";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "crm_property_values_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "crm_students";
            referencedColumns: ["id"];
          },
        ];
      };
      crm_students: {
        Row: {
          email: string;
          heavy: Json;
          id: string;
          payload: Json;
          seq: number;
          tier_id: string;
          version: number;
        };
        Insert: {
          email?: string;
          heavy?: Json;
          id: string;
          payload: Json;
          seq?: number;
          tier_id?: string;
          version?: number;
        };
        Update: {
          email?: string;
          heavy?: Json;
          id?: string;
          payload?: Json;
          seq?: number;
          tier_id?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "crm_students_tier_id_fkey";
            columns: ["tier_id"];
            isOneToOne: false;
            referencedRelation: "crm_tiers";
            referencedColumns: ["id"];
          },
        ];
      };
      crm_tiers: {
        Row: {
          id: string;
          payload: Json;
          seq: number;
          version: number;
        };
        Insert: {
          id: string;
          payload: Json;
          seq?: number;
          version?: number;
        };
        Update: {
          id?: string;
          payload?: Json;
          seq?: number;
          version?: number;
        };
        Relationships: [];
      };
      crm_tombstones: {
        Row: {
          id: string;
          kind: string;
          seq: number;
        };
        Insert: {
          id: string;
          kind: string;
          seq: number;
        };
        Update: {
          id?: string;
          kind?: string;
          seq?: number;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      crm_accept_access_v2: { Args: { p_actor: string }; Returns: undefined };
      crm_admin_json: {
        Args: { x: Database["public"]["Tables"]["crm_admins"]["Row"] };
        Returns: Json;
      };
      crm_apply: { Args: { p_actor: string; p_changes: Json }; Returns: Json };
      crm_chat_context: { Args: { p_student: string }; Returns: Json };
      crm_chat_inbox: {
        Args: { p_students: string[]; p_user: string };
        Returns: Json;
      };
      crm_chat_mark_read: {
        Args: {
          p_kind: string;
          p_recipients: string[];
          p_seq: number;
          p_student: string;
          p_user: string;
        };
        Returns: number;
      };
      crm_chat_message_json: {
        Args: {
          m: Database["public"]["Tables"]["crm_chat_messages"]["Row"];
          p_user: string;
        };
        Returns: Json;
      };
      crm_chat_page: {
        Args: {
          p_after?: number;
          p_before?: number;
          p_limit?: number;
          p_student: string;
          p_user: string;
        };
        Returns: Json;
      };
      crm_chat_post: {
        Args: {
          p_author: string;
          p_body: string;
          p_client: string;
          p_gallery?: Json;
          p_kind: string;
          p_photo?: Json;
          p_recipients: string[];
          p_record: string;
          p_student: string;
        };
        Returns: Json;
      };
      crm_chat_ring: {
        Args: {
          p_event: string;
          p_recipients: string[];
          p_seq: number;
          p_student: string;
        };
        Returns: undefined;
      };
      crm_link_access_v2: {
        Args: {
          p_actor: string;
          p_email: string;
          p_record: string;
          p_role: string;
          p_user: string;
        };
        Returns: undefined;
      };
      crm_load: { Args: { p_actor: string }; Returns: Json };
      crm_load_changes: {
        Args: { p_actor: string; p_since: number };
        Returns: Json;
      };
      crm_load_detail: { Args: { p_student: string }; Returns: Json };
      crm_load_scope: { Args: { p_student: string }; Returns: Json };
      crm_load_scope_user: { Args: { p_user: string }; Returns: Json };
      crm_put: {
        Args: { p_item: Json; p_kind: string; p_rev: number; p_table: string };
        Returns: Record<string, unknown>;
      };
      crm_recent_activity: { Args: { p_limit: number }; Returns: Json };
      crm_student_json: {
        Args: {
          p_detail: boolean;
          p_heavy: Json;
          p_id: string;
          p_payload: Json;
        };
        Returns: Json;
      };
      crm_touch: { Args: { p_id: string; p_kind: string }; Returns: undefined };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
