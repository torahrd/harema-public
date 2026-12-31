export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      list_places: {
        Row: {
          created_at: string
          list_id: string
          saved_place_id: string
        }
        Insert: {
          created_at?: string
          list_id: string
          saved_place_id: string
        }
        Update: {
          created_at?: string
          list_id?: string
          saved_place_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "list_places_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "lists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "list_places_saved_place_id_fkey"
            columns: ["saved_place_id"]
            isOneToOne: false
            referencedRelation: "saved_places"
            referencedColumns: ["id"]
          },
        ]
      }
      lists: {
        Row: {
          color: string | null
          created_at: string
          icon: string | null
          id: string
          name: string
          updated_at: string
          user_id: string
        }
        Insert: {
          color?: string | null
          created_at?: string
          icon?: string | null
          id?: string
          name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          color?: string | null
          created_at?: string
          icon?: string | null
          id?: string
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lists_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ogp_fetch_attempts: {
        Row: {
          completed_at: string | null
          started_at: string
          title: string | null
          url_hash: string
          user_id: string
        }
        Insert: {
          completed_at?: string | null
          started_at?: string
          title?: string | null
          url_hash: string
          user_id: string
        }
        Update: {
          completed_at?: string | null
          started_at?: string
          title?: string | null
          url_hash?: string
          user_id?: string
        }
        Relationships: []
      }
      pin_settings: {
        Row: {
          created_at: string
          list_mode: string
          updated_at: string
          user_id: string
          visit_again_color: string | null
          want_to_go_color: string | null
        }
        Insert: {
          created_at?: string
          list_mode?: string
          updated_at?: string
          user_id: string
          visit_again_color?: string | null
          want_to_go_color?: string | null
        }
        Update: {
          created_at?: string
          list_mode?: string
          updated_at?: string
          user_id?: string
          visit_again_color?: string | null
          want_to_go_color?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pin_settings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      places: {
        Row: {
          cached_at: string
          created_at: string
          google_place_id: string
          id: string
          latitude: number | null
          longitude: number | null
          updated_at: string
        }
        Insert: {
          cached_at?: string
          created_at?: string
          google_place_id: string
          id?: string
          latitude: number | null
          longitude: number | null
          updated_at?: string
        }
        Update: {
          cached_at?: string
          created_at?: string
          google_place_id?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          id: string
          preferred_language: string
          updated_at: string
          username: string
        }
        Insert: {
          created_at?: string
          id: string
          preferred_language?: string
          updated_at?: string
          username: string
        }
        Update: {
          created_at?: string
          id?: string
          preferred_language?: string
          updated_at?: string
          username?: string
        }
        Relationships: []
      }
      saved_places: {
        Row: {
          area: string | null
          created_at: string
          genre: string | null
          google_checked_at: string | null
          id: string
          memo: string | null
          place_id: string | null
          shop_id: number | null
          shop_latitude: number | null
          shop_longitude: number | null
          shop_name: string | null
          source_text: string | null
          source_title: string | null
          status: Database["public"]["Enums"]["saved_place_status"]
          updated_at: string
          user_id: string
        }
        Insert: {
          area?: string | null
          created_at?: string
          genre?: string | null
          google_checked_at?: string | null
          id?: string
          memo?: string | null
          place_id?: string | null
          shop_id?: number | null
          shop_latitude?: number | null
          shop_longitude?: number | null
          shop_name?: string | null
          source_text?: string | null
          source_title?: string | null
          status: Database["public"]["Enums"]["saved_place_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          area?: string | null
          created_at?: string
          genre?: string | null
          google_checked_at?: string | null
          id?: string
          memo?: string | null
          place_id?: string | null
          shop_id?: number | null
          shop_latitude?: number | null
          shop_longitude?: number | null
          shop_name?: string | null
          source_text?: string | null
          source_title?: string | null
          status?: Database["public"]["Enums"]["saved_place_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_places_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "places"
            referencedColumns: ["id"]
          },
        ]
      }
      shared_list_places: {
        Row: {
          area: string | null
          genre: string | null
          id: string
          memo: string | null
          place_id: string | null
          position: number
          saved_place_id: string | null
          shared_list_id: string
          shop_id: number | null
          shop_latitude: number | null
          shop_longitude: number | null
          shop_name: string | null
        }
        Insert: {
          area?: string | null
          genre?: string | null
          id?: string
          memo?: string | null
          place_id?: string | null
          position: number
          saved_place_id?: string | null
          shared_list_id: string
          shop_id?: number | null
          shop_latitude?: number | null
          shop_longitude?: number | null
          shop_name?: string | null
        }
        Update: {
          area?: string | null
          genre?: string | null
          id?: string
          memo?: string | null
          place_id?: string | null
          position?: number
          saved_place_id?: string | null
          shared_list_id?: string
          shop_id?: number | null
          shop_latitude?: number | null
          shop_longitude?: number | null
          shop_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shared_list_places_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "places"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shared_list_places_saved_place_id_fkey"
            columns: ["saved_place_id"]
            isOneToOne: false
            referencedRelation: "saved_places"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shared_list_places_shared_list_id_fkey"
            columns: ["shared_list_id"]
            isOneToOne: false
            referencedRelation: "shared_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      shared_list_votes: {
        Row: {
          nickname: string
          nickname_key: string | null
          position: number
          shared_list_id: string
          voted_at: string
        }
        Insert: {
          nickname: string
          nickname_key?: never
          position: number
          shared_list_id: string
          voted_at?: string
        }
        Update: {
          nickname?: string
          nickname_key?: never
          position?: number
          shared_list_id?: string
          voted_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shared_list_votes_shared_list_id_fkey"
            columns: ["shared_list_id"]
            isOneToOne: false
            referencedRelation: "shared_lists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shared_list_votes_shared_list_id_position_fkey"
            columns: ["shared_list_id", "position"]
            isOneToOne: false
            referencedRelation: "shared_list_places"
            referencedColumns: ["shared_list_id", "position"]
          },
        ]
      }
      shared_lists: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          name: string
          token: string
          user_id: string
        }
        Insert: {
          created_at?: string
          expires_at?: string
          id?: string
          name: string
          token?: string
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          name?: string
          token?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shared_lists_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_agreements: {
        Row: {
          agreed_at: string
          agreed_privacy_version: number | null
          agreed_terms_version: number | null
          created_at: string
          user_id: string
          version_agreed_at: string | null
        }
        Insert: {
          agreed_at?: string
          agreed_privacy_version?: number | null
          agreed_terms_version?: number | null
          created_at?: string
          user_id: string
          version_agreed_at?: string | null
        }
        Update: {
          agreed_at?: string
          agreed_privacy_version?: number | null
          agreed_terms_version?: number | null
          created_at?: string
          user_id?: string
          version_agreed_at?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      agree_current: { Args: never; Returns: string }
      agreement_state: {
        Args: never
        Returns: {
          agreed: boolean
          lists_open: boolean
          notice_doc: string
          notice_due: boolean
          notice_effective_on: string
          notice_en: string[]
          notice_ja: string[]
          notice_version: number
        }[]
      }
      begin_withdrawal: { Args: never; Returns: string }
      check_request: { Args: never; Returns: undefined }
      claim_ogp_fetch: {
        Args: { p_url_hash: string }
        Returns: {
          allowed: boolean
          cached_title: string
        }[]
      }
      claim_place_import: {
        Args: { p_count: number }
        Returns: {
          granted: number
          reason: string | null
          resets_at: string
        }[]
      }
      claim_place_refresh_batch: {
        Args: { p_limit: number }
        Returns: {
          google_place_id: string
        }[]
      }
      claim_shop_name_checks: {
        Args: never
        Returns: {
          google_place_id: string
          latitude: number
          longitude: number
          saved_place_id: string
          shop_id: number
          shop_name: string
        }[]
      }
      cleanup_ogp_fetch_attempts: { Args: never; Returns: undefined }
      complete_ogp_fetch: {
        Args: { p_title: string; p_url_hash: string }
        Returns: undefined
      }
      complete_onboarding: { Args: { p_username: string }; Returns: undefined }
      create_shared_list: {
        Args: { p_days: number; p_items: Json; p_name: string }
        Returns: {
          expires_at: string
          id: string
          token: string
        }[]
      }
      cron_health: {
        Args: never
        Returns: {
          cleanup_ogp: boolean
          purge_coords: boolean
          refresh_places: boolean
        }[]
      }
      current_agreement: {
        Args: never
        Returns: {
          agreed: boolean
          notice_due: boolean
        }[]
      }
      finish_shop_name_check: {
        Args: { p_saved_place_id: string; p_shop_id: number | null }
        Returns: boolean
      }
      finish_withdrawal: { Args: never; Returns: undefined }
      get_shop: {
        Args: { p_shop_id: number }
        Returns: {
          area: string
          genre: string | null
          latitude: number
          longitude: number
          shop_name: string
        }[]
      }
      import_shared_list: {
        Args: { p_token: string }
        Returns: {
          added: number
          already: number
        }[]
      }
      ogp_fetch_window: { Args: never; Returns: string }
      pin_settings_state: {
        Args: never
        Returns: {
          list_mode: string
          pin_open: boolean
          visit_again_color: string
          want_to_go_color: string
        }[]
      }
      place_import_state: {
        Args: never
        Returns: {
          all_day_left: number
          all_total_left: number
          import_open: boolean
          resets_at: string
          user_day_left: number
          user_total_left: number
        }[]
      }
      places: {
        Args: { "": Database["public"]["Tables"]["shared_list_places"]["Row"] }
        Returns: {
          cached_at: string
          created_at: string
          google_place_id: string
          id: string
          latitude: number | null
          longitude: number | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "shared_list_places"
          to: "places"
          isOneToOne: true
          isSetofReturn: true
        }
      }
      record_agreement: { Args: never; Returns: string }
      revoke_this_session: { Args: never; Returns: undefined }
      save_imported_places: {
        Args: { p_places: Json; p_target: Json }
        Returns: {
          new_place_ids: string[]
          shared_place_ids: string[]
          target: Json
        }[]
      }
      save_memo_shop: {
        Args: {
          p_area: string | null
          p_genre: string | null
          p_id: string | null
          p_list_ids: string[]
          p_memo: string | null
          p_place_id: string | null
          p_shop_id: number | null
          p_shop_latitude: number | null
          p_shop_longitude: number | null
          p_shop_name: string | null
          p_source_text: string | null
          p_source_title: string | null
          p_status: Database["public"]["Enums"]["saved_place_status"]
        }
        Returns: {
          outcome: string
          saved_place_id: string
        }[]
      }
      saved_places: {
        Args: { "": Database["public"]["Tables"]["shared_list_places"]["Row"] }
        Returns: {
          area: string | null
          created_at: string
          genre: string | null
          google_checked_at: string | null
          id: string
          memo: string | null
          place_id: string | null
          shop_id: number | null
          shop_latitude: number | null
          shop_longitude: number | null
          shop_name: string | null
          source_text: string | null
          source_title: string | null
          status: Database["public"]["Enums"]["saved_place_status"]
          updated_at: string
          user_id: string
        }[]
        SetofOptions: {
          from: "shared_list_places"
          to: "saved_places"
          isOneToOne: true
          isSetofReturn: true
        }
      }
      search_shops: { Args: { p_query: string }; Returns: Json }
      session_is_valid: { Args: never; Returns: boolean }
      set_shared_list_expiry: {
        Args: { p_days: number; p_shared_list_id: string }
        Returns: string
      }
      shared_list_view: {
        Args: { p_token: string }
        Returns: {
          area: string | null
          expires_at: string
          genre: string | null
          google_place_id: string | null
          list_name: string
          memo: string | null
          position: number | null
          row_id: string | null
          shop_latitude: number | null
          shop_longitude: number | null
          shop_name: string | null
          source_title: string | null
          source_url: string | null
          votes: number | null
          voters: string[] | null
        }[]
      }
      shared_list_vote:
        | {
            Args: {
              p_action: string
              p_nickname: string
              p_position?: number
              p_token: string
            }
            Returns: string
          }
        | {
            Args: {
              p_action: string
              p_google_place_id: string
              p_nickname: string
              p_position: number
              p_token: string
            }
            Returns: string
          }
      shared_list_vote_counts: {
        Args: { p_shared_list_id: string }
        Returns: {
          position: number
          votes: number
          voters: string[]
        }[]
      }
      shared_list_vote_row: {
        Args: {
          p_action: string
          p_nickname: string
          p_row: string
          p_token: string
        }
        Returns: string
      }
      shared_list_vote_status: {
        Args: { p_nickname: string; p_token: string }
        Returns: {
          position: number | null
          state: string
        }[]
      }
      shared_lists_open: { Args: never; Returns: boolean }
      shared_lists_search_open: { Args: never; Returns: boolean }
      shared_lists_shops_open: { Args: never; Returns: boolean }
      shop_fields_open: { Args: never; Returns: boolean }
      upsert_place: {
        Args: {
          p_google_place_id: string
          p_latitude: number
          p_longitude: number
        }
        Returns: string
      }
    }
    Enums: {
      saved_place_status: "want_to_go" | "visit_again" | "no_thanks"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      saved_place_status: ["want_to_go", "visit_again", "no_thanks"],
    },
  },
} as const

