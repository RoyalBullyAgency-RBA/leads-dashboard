export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: { extensions?: Json; operationName?: string; query?: string; variables?: Json };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      callsling_api_rows: {
        Row: {
          body: string;
          callsling_id: string | null;
          feed: string;
          id: string;
          kind: string;
          payload: Json | null;
          read_at: string;
          stored_at: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          callsling_id?: string | null;
          feed: string;
          id?: string;
          kind: string;
          payload?: Json | null;
          read_at: string;
          stored_at?: string;
        };
        Update: {
          body?: string;
          callsling_id?: string | null;
          feed?: string;
          id?: string;
          kind?: string;
          payload?: Json | null;
          read_at?: string;
          stored_at?: string;
        };
        Relationships: [];
      };
      callsling_companies: {
        Row: {
          campaign_id: string | null;
          campaign_name: string | null;
          client_id: string | null;
          company_id: string;
          company_name: string;
          created_at: string;
          link_version: number;
        };
        ComputedFields: never;
        Insert: {
          campaign_id?: string | null;
          campaign_name?: string | null;
          client_id?: string | null;
          company_id: string;
          company_name: string;
          created_at?: string;
          link_version?: number;
        };
        Update: {
          campaign_id?: string | null;
          campaign_name?: string | null;
          client_id?: string | null;
          company_id?: string;
          company_name?: string;
          created_at?: string;
          link_version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "callsling_companies_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["id"];
          },
        ];
      };
      callsling_deliveries: {
        Row: {
          body: string;
          body_base64: string | null;
          content_type: string | null;
          headers: NonNullable<Json>;
          id: string;
          payload: Json | null;
          received_at: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          body_base64?: string | null;
          content_type?: string | null;
          headers: NonNullable<Json>;
          id?: string;
          payload?: Json | null;
          received_at?: string;
        };
        Update: {
          body?: string;
          body_base64?: string | null;
          content_type?: string | null;
          headers?: NonNullable<Json>;
          id?: string;
          payload?: Json | null;
          received_at?: string;
        };
        Relationships: [];
      };
      callsling_numbers: {
        Row: {
          company_id: string | null;
          created_at: string;
          phone_number: string;
          source: string | null;
          tracking_number_id: string;
        };
        ComputedFields: never;
        Insert: {
          company_id?: string | null;
          created_at?: string;
          phone_number: string;
          source?: string | null;
          tracking_number_id: string;
        };
        Update: {
          company_id?: string | null;
          created_at?: string;
          phone_number?: string;
          source?: string | null;
          tracking_number_id?: string;
        };
        Relationships: [];
      };
      callsling_recordings: {
        Row: {
          attempts: number;
          bytes: number | null;
          call_id: string;
          claimed_until: string | null;
          content_type: string | null;
          gone_at: string | null;
          last_error: string | null;
          last_tried_at: string | null;
          queued_at: string;
          recording_url: string;
          stored_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          bytes?: number | null;
          call_id: string;
          claimed_until?: string | null;
          content_type?: string | null;
          gone_at?: string | null;
          last_error?: string | null;
          last_tried_at?: string | null;
          queued_at?: string;
          recording_url: string;
          stored_at?: string | null;
        };
        Update: {
          attempts?: number;
          bytes?: number | null;
          call_id?: string;
          claimed_until?: string | null;
          content_type?: string | null;
          gone_at?: string | null;
          last_error?: string | null;
          last_tried_at?: string | null;
          queued_at?: string;
          recording_url?: string;
          stored_at?: string | null;
        };
        Relationships: [];
      };
      client_creations: {
        Row: {
          actor: string;
          client_id: string;
          companies: string[];
          created_at: string;
        };
        ComputedFields: never;
        Insert: {
          actor: string;
          client_id: string;
          companies: string[];
          created_at?: string;
        };
        Update: {
          actor?: string;
          client_id?: string;
          companies?: string[];
          created_at?: string;
        };
        Relationships: [];
      };
      clients: {
        Row: {
          active: boolean;
          created_at: string;
          facade_email: string | null;
          flag: string | null;
          id: string;
          jobs_access: string;
          jobs_crm: string | null;
          jobs_intake: string;
          name: string;
          owner_name: string | null;
          service_area: string | null;
          trade: string | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          facade_email?: string | null;
          flag?: string | null;
          id?: string;
          jobs_access?: string;
          jobs_crm?: string | null;
          jobs_intake?: string;
          name: string;
          owner_name?: string | null;
          service_area?: string | null;
          trade?: string | null;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          facade_email?: string | null;
          flag?: string | null;
          id?: string;
          jobs_access?: string;
          jobs_crm?: string | null;
          jobs_intake?: string;
          name?: string;
          owner_name?: string | null;
          service_area?: string | null;
          trade?: string | null;
        };
        Relationships: [];
      };
      invites: {
        Row: {
          id: string;
          made_at: string;
          made_by: string | null;
          role: Database["public"]["Enums"]["team_role"];
          token: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          made_at?: string;
          made_by?: string | null;
          role: Database["public"]["Enums"]["team_role"];
          token?: string;
        };
        Update: {
          id?: string;
          made_at?: string;
          made_by?: string | null;
          role?: Database["public"]["Enums"]["team_role"];
          token?: string;
        };
        Relationships: [];
      };
      link_changes: {
        Row: {
          actor: string;
          added: string[];
          changed_at: string;
          removed: string[];
          workspace: string;
        };
        ComputedFields: never;
        Insert: {
          actor: string;
          added: string[];
          changed_at?: string;
          removed: string[];
          workspace: string;
        };
        Update: {
          actor?: string;
          added?: string[];
          changed_at?: string;
          removed?: string[];
          workspace?: string;
        };
        Relationships: [];
      };
      pending_staff: {
        Row: {
          added_at: string;
          added_by: string | null;
          email: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          added_at?: string;
          added_by?: string | null;
          email: string;
          user_id: string;
        };
        Update: {
          added_at?: string;
          added_by?: string | null;
          email?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      staff: {
        Row: {
          added_at: string;
          added_by: string | null;
          email: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          added_at?: string;
          added_by?: string | null;
          email: string;
          user_id: string;
        };
        Update: {
          added_at?: string;
          added_by?: string | null;
          email?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      team_removals: {
        Row: {
          removed_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          removed_at?: string;
          user_id: string;
        };
        Update: {
          removed_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      teammates: {
        Row: {
          joined_at: string;
          name: string;
          role: Database["public"]["Enums"]["team_role"];
          user_id: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          joined_at?: string;
          name: string;
          role: Database["public"]["Enums"]["team_role"];
          user_id: string;
          version?: number;
        };
        Update: {
          joined_at?: string;
          name?: string;
          role?: Database["public"]["Enums"]["team_role"];
          user_id?: string;
          version?: number;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      activity_page: {
        Args: { before_id?: string; before_time?: string; page_size: number };
        Returns: {
          client_id: string;
          company_id: string;
          direction: string;
          event_id: string;
          feeds: string[];
          message_body: string;
          occurred_at: string;
          recording_key: string;
          shown_feed: string;
          source: string;
          status: string;
          tracking_number_id: string;
          versions: number;
        }[];
      };
      agency_overview: {
        Args: { prior_end?: string; prior_start?: string; since_at: string; until_at: string };
        Returns: Json;
      };
      bridge_staff: { Args: { approved: Json }; Returns: undefined };
      callsling_company_name: { Args: { company: string }; Returns: string };
      can_play_call: { Args: { recording: string; workspace: string }; Returns: boolean };
      can_remove_staff: { Args: { target: string }; Returns: boolean };
      change_links: {
        Args: { additions: Json; removals: Json; workspace: string };
        Returns: string;
      };
      client_overview: {
        Args: {
          prior_end?: string;
          prior_start?: string;
          since_at: string;
          until_at: string;
          workspace: string;
        };
        Returns: Json;
      };
      company_catalog: { Args: Record<PropertyKey, never>; Returns: Json };
      contact_history: {
        Args: { anchor: string; person: string; until_at: string; workspace: string };
        Returns: Json;
      };
      create_client: { Args: { business: string; claims: Json }; Returns: string };
      invite_active: { Args: { checked_at: string; created: string }; Returns: boolean };
      invite_role: { Args: { link: string }; Returns: Database["public"]["Enums"]["team_role"] };
      is_staff: { Args: Record<PropertyKey, never>; Returns: boolean };
      join_team: {
        Args: { link: string; name: string };
        Returns: Database["public"]["Enums"]["team_role"];
      };
      lead_page: {
        Args: {
          activity_filter?: string;
          category?: string;
          channel?: string;
          page_index: number;
          query_text?: string;
          show_all: boolean;
          since_at: string;
          until_at: string;
          workspace: string;
        };
        Returns: Json;
      };
      mail_invite_role: {
        Args: { link: string };
        Returns: Database["public"]["Enums"]["team_role"];
      };
      may_manage: { Args: { target: Database["public"]["Enums"]["team_role"] }; Returns: boolean };
      my_role: {
        Args: Record<PropertyKey, never>;
        Returns: Database["public"]["Enums"]["team_role"];
      };
      pending_mail_invite: { Args: Record<PropertyKey, never>; Returns: string };
      remove_teammate: { Args: { teammate: string }; Returns: boolean };
      set_role: {
        Args: {
          new_role: Database["public"]["Enums"]["team_role"];
          read_version: number;
          teammate: string;
        };
        Returns: boolean;
      };
      store_callsling_api_rows: { Args: { rows: Json }; Returns: number };
      team: {
        Args: Record<PropertyKey, never>;
        Returns: {
          email: string;
          joined_at: string;
          name: string;
          role: Database["public"]["Enums"]["team_role"];
          user_id: string;
          version: number;
        }[];
      };
    };
    Enums: {
      team_role: "owner" | "admin" | "member";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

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
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      team_role: ["owner", "admin", "member"],
    },
  },
} as const;
