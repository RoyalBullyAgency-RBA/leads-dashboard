export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      callsling_api_rows: {
        Row: {
          body: string
          callsling_id: string | null
          feed: string
          id: string
          kind: string
          payload: Json | null
          read_at: string
          stored_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          callsling_id?: string | null
          feed: string
          id?: string
          kind: string
          payload?: Json | null
          read_at: string
          stored_at?: string
        }
        Update: {
          body?: string
          callsling_id?: string | null
          feed?: string
          id?: string
          kind?: string
          payload?: Json | null
          read_at?: string
          stored_at?: string
        }
        Relationships: []
      }
      callsling_companies: {
        Row: {
          campaign_id: string | null
          campaign_name: string | null
          client_id: string | null
          company_id: string
          company_name: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          campaign_id?: string | null
          campaign_name?: string | null
          client_id?: string | null
          company_id: string
          company_name: string
          created_at?: string
        }
        Update: {
          campaign_id?: string | null
          campaign_name?: string | null
          client_id?: string | null
          company_id?: string
          company_name?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "callsling_companies_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      callsling_connection: {
        Row: {
          id: boolean
          last_refused_at: string | null
          last_refused_reason: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          last_refused_at?: string | null
          last_refused_reason?: string | null
        }
        Update: {
          id?: boolean
          last_refused_at?: string | null
          last_refused_reason?: string | null
        }
        Relationships: []
      }
      callsling_deliveries: {
        Row: {
          body: string
          body_base64: string | null
          content_type: string | null
          headers: NonNullable<Json>
          id: string
          payload: Json | null
          received_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          body_base64?: string | null
          content_type?: string | null
          headers: NonNullable<Json>
          id?: string
          payload?: Json | null
          received_at?: string
        }
        Update: {
          body?: string
          body_base64?: string | null
          content_type?: string | null
          headers?: NonNullable<Json>
          id?: string
          payload?: Json | null
          received_at?: string
        }
        Relationships: []
      }
      callsling_numbers: {
        Row: {
          company_id: string | null
          created_at: string
          phone_number: string
          source: string | null
          tracking_number_id: string
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          created_at?: string
          phone_number: string
          source?: string | null
          tracking_number_id: string
        }
        Update: {
          company_id?: string | null
          created_at?: string
          phone_number?: string
          source?: string | null
          tracking_number_id?: string
        }
        Relationships: []
      }
      callsling_recording_tries: {
        Row: {
          call_id: string
          counts: boolean
          ended_at: string
          error: string | null
          id: number
          kept: boolean
        }
        ComputedFields: never
        Insert: {
          call_id: string
          counts: boolean
          ended_at?: string
          error?: string | null
          id?: never
          kept: boolean
        }
        Update: {
          call_id?: string
          counts?: boolean
          ended_at?: string
          error?: string | null
          id?: never
          kept?: boolean
        }
        Relationships: []
      }
      callsling_recordings: {
        Row: {
          attempts: number
          bytes: number | null
          call_id: string
          claimed_until: string | null
          content_type: string | null
          first_404_at: string | null
          gone_at: string | null
          last_error: string | null
          last_tried_at: string | null
          queued_at: string
          recording_url: string
          stored_at: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          bytes?: number | null
          call_id: string
          claimed_until?: string | null
          content_type?: string | null
          first_404_at?: string | null
          gone_at?: string | null
          last_error?: string | null
          last_tried_at?: string | null
          queued_at?: string
          recording_url: string
          stored_at?: string | null
        }
        Update: {
          attempts?: number
          bytes?: number | null
          call_id?: string
          claimed_until?: string | null
          content_type?: string | null
          first_404_at?: string | null
          gone_at?: string | null
          last_error?: string | null
          last_tried_at?: string | null
          queued_at?: string
          recording_url?: string
          stored_at?: string | null
        }
        Relationships: []
      }
      callsling_sync: {
        Row: {
          daily_cycle: Json | null
          daily_first: boolean
          daily_read_at: string | null
          id: boolean
          last_request_at: string | null
          last_run_ended_at: string | null
          last_run_message: string | null
          last_run_outcome: string | null
          last_run_requests: number | null
          last_run_rows: number | null
          last_run_started_at: string | null
          last_run_stored: number | null
          paused_until: string | null
          recent_cycle: Json | null
          running_until: string | null
        }
        ComputedFields: never
        Insert: {
          daily_cycle?: Json | null
          daily_first?: boolean
          daily_read_at?: string | null
          id?: boolean
          last_request_at?: string | null
          last_run_ended_at?: string | null
          last_run_message?: string | null
          last_run_outcome?: string | null
          last_run_requests?: number | null
          last_run_rows?: number | null
          last_run_started_at?: string | null
          last_run_stored?: number | null
          paused_until?: string | null
          recent_cycle?: Json | null
          running_until?: string | null
        }
        Update: {
          daily_cycle?: Json | null
          daily_first?: boolean
          daily_read_at?: string | null
          id?: boolean
          last_request_at?: string | null
          last_run_ended_at?: string | null
          last_run_message?: string | null
          last_run_outcome?: string | null
          last_run_requests?: number | null
          last_run_rows?: number | null
          last_run_started_at?: string | null
          last_run_stored?: number | null
          paused_until?: string | null
          recent_cycle?: Json | null
          running_until?: string | null
        }
        Relationships: []
      }
      callsling_sync_tickets: {
        Row: {
          issued_at: string
          ticket: string
        }
        ComputedFields: never
        Insert: {
          issued_at?: string
          ticket: string
        }
        Update: {
          issued_at?: string
          ticket?: string
        }
        Relationships: []
      }
      client_contacts: {
        Row: {
          client_id: string
          created_at: string
          forwards_to: string[]
          id: string
          kind: string
          origin: string
          origin_date: string
          status: string
          value: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          forwards_to?: string[]
          id?: string
          kind: string
          origin?: string
          origin_date?: string
          status?: string
          value: string
        }
        Update: {
          client_id?: string
          created_at?: string
          forwards_to?: string[]
          id?: string
          kind?: string
          origin?: string
          origin_date?: string
          status?: string
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_contacts_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_domains: {
        Row: {
          client_id: string
          created_at: string
          dns_company: string | null
          dns_control: string | null
          id: string
          mail_company: string | null
          mail_host: string | null
          name: string
          owner: string | null
          owner_company: string | null
          role: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          dns_company?: string | null
          dns_control?: string | null
          id?: string
          mail_company?: string | null
          mail_host?: string | null
          name: string
          owner?: string | null
          owner_company?: string | null
          role: string
        }
        Update: {
          client_id?: string
          created_at?: string
          dns_company?: string | null
          dns_control?: string | null
          id?: string
          mail_company?: string | null
          mail_host?: string | null
          name?: string
          owner?: string | null
          owner_company?: string | null
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_domains_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_recipient_added: {
        Row: {
          client_id: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
        }
        Update: {
          client_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_recipient_added_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          active: boolean
          created_at: string
          flag: string | null
          id: string
          jobs_access: string
          jobs_crm: string | null
          jobs_intake: string
          name: string
          owner_name: string | null
          service_area: string | null
          trade: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          flag?: string | null
          id?: string
          jobs_access?: string
          jobs_crm?: string | null
          jobs_intake?: string
          name: string
          owner_name?: string | null
          service_area?: string | null
          trade?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          flag?: string | null
          id?: string
          jobs_access?: string
          jobs_crm?: string | null
          jobs_intake?: string
          name?: string
          owner_name?: string | null
          service_area?: string | null
          trade?: string | null
        }
        Relationships: []
      }
      config_changes: {
        Row: {
          after: string | null
          before: string | null
          change: string
          changed_at: string
          changed_by: string | null
          client_id: string | null
          field: string | null
          id: number
          row_id: string | null
          table_name: string
        }
        ComputedFields: never
        Insert: {
          after?: string | null
          before?: string | null
          change: string
          changed_at?: string
          changed_by?: string | null
          client_id?: string | null
          field?: string | null
          id?: never
          row_id?: string | null
          table_name: string
        }
        Update: {
          after?: string | null
          before?: string | null
          change?: string
          changed_at?: string
          changed_by?: string | null
          client_id?: string | null
          field?: string | null
          id?: never
          row_id?: string | null
          table_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "config_changes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      facade_phone_ring_tos: {
        Row: {
          created_at: string
          ring_to: string | null
          tracking_number_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          ring_to?: string | null
          tracking_number_id: string
        }
        Update: {
          created_at?: string
          ring_to?: string | null
          tracking_number_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "facade_phone_ring_tos_tracking_number_id_fkey"
            columns: ["tracking_number_id"]
            isOneToOne: true
            referencedRelation: "callsling_numbers"
            referencedColumns: ["tracking_number_id"]
          },
          {
            foreignKeyName: "facade_phone_ring_tos_tracking_number_id_fkey"
            columns: ["tracking_number_id"]
            isOneToOne: true
            referencedRelation: "facade_phone_ring_tos_by_client"
            referencedColumns: ["tracking_number_id"]
          },
        ]
      }
      global_recipients_off: {
        Row: {
          client_id: string
          created_at: string
          recipient_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          recipient_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          recipient_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "global_recipients_off_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "global_recipients_off_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "recipients"
            referencedColumns: ["id"]
          },
        ]
      }
      global_settings: {
        Row: {
          created_at: string
          forward_to: string[]
          id: boolean
          origin: string
          origin_date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          forward_to?: string[]
          id?: boolean
          origin: string
          origin_date: string
        }
        Update: {
          created_at?: string
          forward_to?: string[]
          id?: boolean
          origin?: string
          origin_date?: string
        }
        Relationships: []
      }
      health: {
        Row: {
          checked_at: string
          failing_since: string | null
          key: string
          message: string | null
          retry_at: string | null
          status: string
          system: string
        }
        ComputedFields: never
        Insert: {
          checked_at: string
          failing_since?: string | null
          key: string
          message?: string | null
          retry_at?: string | null
          status: string
          system: string
        }
        Update: {
          checked_at?: string
          failing_since?: string | null
          key?: string
          message?: string | null
          retry_at?: string | null
          status?: string
          system?: string
        }
        Relationships: []
      }
      health_changes: {
        Row: {
          changed_at: string
          from_status: string | null
          id: number
          key: string
          message: string | null
          system: string
          to_status: string
        }
        ComputedFields: never
        Insert: {
          changed_at: string
          from_status?: string | null
          id?: never
          key: string
          message?: string | null
          system: string
          to_status: string
        }
        Update: {
          changed_at?: string
          from_status?: string | null
          id?: never
          key?: string
          message?: string | null
          system?: string
          to_status?: string
        }
        Relationships: []
      }
      jobs: {
        Row: {
          body: string
          client_id: string
          crm_job_id: string
          id: string
          jobs_crm: string
          payload: Json | null
          read_at: string
          source: string
          source_name: string
          stored_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          client_id: string
          crm_job_id: string
          id?: string
          jobs_crm: string
          payload?: Json | null
          read_at: string
          source: string
          source_name: string
          stored_at?: string
        }
        Update: {
          body?: string
          client_id?: string
          crm_job_id?: string
          id?: string
          jobs_crm?: string
          payload?: Json | null
          read_at?: string
          source?: string
          source_name?: string
          stored_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "jobs_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      jobs_crm_keys: {
        Row: {
          client_id: string
          key: string
          set_at: string
          set_by: string | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          key: string
          set_at?: string
          set_by?: string | null
        }
        Update: {
          client_id?: string
          key?: string
          set_at?: string
          set_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "jobs_crm_keys_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      recipients: {
        Row: {
          address: string
          channels: string[]
          client_id: string | null
          created_at: string
          how: string
          id: string
          name: string
          switched_on: boolean
          recipient_text: string | null
        }
        ComputedFields: "recipient_text"
        Insert: {
          address: string
          channels?: string[]
          client_id?: string | null
          created_at?: string
          how: string
          id?: string
          name: string
          switched_on?: boolean
        }
        Update: {
          address?: string
          channels?: string[]
          client_id?: string | null
          created_at?: string
          how?: string
          id?: string
          name?: string
          switched_on?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "recipients_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      staff: {
        Row: {
          added_at: string
          added_by: string | null
          email: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          added_by?: string | null
          email: string
          user_id: string
        }
        Update: {
          added_at?: string
          added_by?: string | null
          email?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      facade_phone_ring_tos_by_client: {
        Row: {
          client_id: string | null
          phone_number: string | null
          ring_to: string | null
          tracking_number_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "callsling_companies_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      add_staff: {
        Args: { added_by: string; person_email: string }
        Returns: {
          added: boolean
          confirmed: boolean
          staff_user: string
        }[]
      }
      callsling_company_name: { Args: { company: string }; Returns: string }
      check_callsling_health: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      claim_callsling_recording: {
        Args: { lease_seconds: number; now_please?: boolean }
        Returns: {
          attempts: number
          call_id: string
          first_404_at: string
          recording_url: string
        }[]
      }
      claim_callsling_sync: {
        Args: { lease_seconds: number }
        Returns: {
          daily_cycle: Json | null
          daily_first: boolean
          daily_read_at: string | null
          id: boolean
          last_request_at: string | null
          last_run_ended_at: string | null
          last_run_message: string | null
          last_run_outcome: string | null
          last_run_requests: number | null
          last_run_rows: number | null
          last_run_started_at: string | null
          last_run_stored: number | null
          paused_until: string | null
          recent_cycle: Json | null
          running_until: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "callsling_sync"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      domain_party_text: {
        Args: { company: string; party: string }
        Returns: string
      }
      domain_role_text: { Args: { role: string }; Returns: string }
      fill_in_callsling_numbers_and_companies: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      health_time: { Args: { at: string }; Returns: string }
      is_email_address: { Args: { value: string }; Returns: boolean }
      is_staff: { Args: Record<PropertyKey, never>; Returns: boolean }
      issue_callsling_sync_ticket: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      jobs_crm_key_set: {
        Args: { client: string }
        Returns: {
          set_at: string
          set_by: string
        }[]
      }
      phone_digits: { Args: { value: string }; Returns: string }
      recipient_text: {
        Args: {
          r: Omit<
            Database["public"]["Tables"]["recipients"]["Row"],
            Database["public"]["Tables"]["recipients"]["ComputedFields"]
          >
        }
        Returns: string
      }
      record_callsling_recordings_health: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      record_health: { Args: { results: Json }; Returns: undefined }
      record_ring_to_health: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      redeem_callsling_sync_ticket: {
        Args: { ticket: string }
        Returns: boolean
      }
      remove_jobs_crm_key: { Args: { client: string }; Returns: undefined }
      seed_client_recipient: {
        Args: { for_client: string; own_email: string }
        Returns: undefined
      }
      seed_global_recipients: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      set_jobs_crm_key: {
        Args: { client: string; jobs_crm_key: string }
        Returns: {
          set_at: string
          set_by: string
        }[]
      }
      store_callsling_api_rows: { Args: { rows: Json }; Returns: number }
      store_jobs: { Args: { rows: Json }; Returns: number }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
