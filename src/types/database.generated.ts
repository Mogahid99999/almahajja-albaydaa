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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      app_config: {
        Row: {
          key: string
          updated_at: string
          value: string
        }
        Insert: {
          key: string
          updated_at?: string
          value?: string
        }
        Update: {
          key?: string
          updated_at?: string
          value?: string
        }
        Relationships: []
      }
      app_ratings: {
        Row: {
          created_at: string
          id: string
          message: string | null
          stars: number
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          message?: string | null
          stars: number
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string | null
          stars?: number
          user_id?: string
        }
        Relationships: []
      }
      attachments: {
        Row: {
          body: string | null
          created_at: string
          description: string | null
          external_url: string | null
          id: string
          lecture_id: string | null
          order: number
          search_vec: unknown
          section_id: string | null
          storage_path: string | null
          title: string
          type: Database["public"]["Enums"]["attachment_type"]
          updated_at: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          description?: string | null
          external_url?: string | null
          id?: string
          lecture_id?: string | null
          order?: number
          search_vec?: unknown
          section_id?: string | null
          storage_path?: string | null
          title: string
          type: Database["public"]["Enums"]["attachment_type"]
          updated_at?: string
        }
        Update: {
          body?: string | null
          created_at?: string
          description?: string | null
          external_url?: string | null
          id?: string
          lecture_id?: string | null
          order?: number
          search_vec?: unknown
          section_id?: string | null
          storage_path?: string | null
          title?: string
          type?: Database["public"]["Enums"]["attachment_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "attachments_lecture_id_fkey"
            columns: ["lecture_id"]
            isOneToOne: false
            referencedRelation: "lectures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attachments_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id"]
          },
        ]
      }
      backup_log: {
        Row: {
          actor_id: string | null
          actor_name: string | null
          app_version: string | null
          backup_format_version: string | null
          error_code: string | null
          error_message: string | null
          file_name: string | null
          finished_at: string | null
          id: string
          media_bytes: number | null
          media_count: number | null
          operation_type: Database["public"]["Enums"]["backup_op_type"]
          restore_id: string | null
          restore_mode: Database["public"]["Enums"]["restore_mode"] | null
          schema_version: string | null
          size_bytes: number | null
          started_at: string
          status: Database["public"]["Enums"]["backup_op_status"]
          table_counts: Json | null
        }
        Insert: {
          actor_id?: string | null
          actor_name?: string | null
          app_version?: string | null
          backup_format_version?: string | null
          error_code?: string | null
          error_message?: string | null
          file_name?: string | null
          finished_at?: string | null
          id?: string
          media_bytes?: number | null
          media_count?: number | null
          operation_type: Database["public"]["Enums"]["backup_op_type"]
          restore_id?: string | null
          restore_mode?: Database["public"]["Enums"]["restore_mode"] | null
          schema_version?: string | null
          size_bytes?: number | null
          started_at?: string
          status?: Database["public"]["Enums"]["backup_op_status"]
          table_counts?: Json | null
        }
        Update: {
          actor_id?: string | null
          actor_name?: string | null
          app_version?: string | null
          backup_format_version?: string | null
          error_code?: string | null
          error_message?: string | null
          file_name?: string | null
          finished_at?: string | null
          id?: string
          media_bytes?: number | null
          media_count?: number | null
          operation_type?: Database["public"]["Enums"]["backup_op_type"]
          restore_id?: string | null
          restore_mode?: Database["public"]["Enums"]["restore_mode"] | null
          schema_version?: string | null
          size_bytes?: number | null
          started_at?: string
          status?: Database["public"]["Enums"]["backup_op_status"]
          table_counts?: Json | null
        }
        Relationships: []
      }
      blocked_words: {
        Row: {
          created_at: string
          id: string
          word: string
        }
        Insert: {
          created_at?: string
          id?: string
          word: string
        }
        Update: {
          created_at?: string
          id?: string
          word?: string
        }
        Relationships: []
      }
      broadcast_views: {
        Row: {
          broadcast_id: string
          user_id: string
          viewed_at: string
        }
        Insert: {
          broadcast_id: string
          user_id: string
          viewed_at?: string
        }
        Update: {
          broadcast_id?: string
          user_id?: string
          viewed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "broadcast_views_broadcast_id_fkey"
            columns: ["broadcast_id"]
            isOneToOne: false
            referencedRelation: "broadcasts"
            referencedColumns: ["id"]
          },
        ]
      }
      broadcasts: {
        Row: {
          audio_path: string | null
          body: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          id: string
          image_path: string | null
          link_label: string | null
          link_url: string | null
          published_at: string | null
          show_on_home: boolean
          title: string
          updated_at: string
        }
        Insert: {
          audio_path?: string | null
          body: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          image_path?: string | null
          link_label?: string | null
          link_url?: string | null
          published_at?: string | null
          show_on_home?: boolean
          title: string
          updated_at?: string
        }
        Update: {
          audio_path?: string | null
          body?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          image_path?: string | null
          link_label?: string | null
          link_url?: string | null
          published_at?: string | null
          show_on_home?: boolean
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      buddy_encouragements: {
        Row: {
          from_user_id: string
          id: string
          phrase_key: string
          sent_at: string
          to_user_id: string
        }
        Insert: {
          from_user_id: string
          id?: string
          phrase_key: string
          sent_at?: string
          to_user_id: string
        }
        Update: {
          from_user_id?: string
          id?: string
          phrase_key?: string
          sent_at?: string
          to_user_id?: string
        }
        Relationships: []
      }
      buddy_goals: {
        Row: {
          a_user_id: string
          b_user_id: string
          created_at: string
          created_by: string
          ends_on: string
          id: string
          metric: string
          responded_at: string | null
          starts_on: string
          status: string
          target: number
        }
        Insert: {
          a_user_id: string
          b_user_id: string
          created_at?: string
          created_by: string
          ends_on: string
          id?: string
          metric: string
          responded_at?: string | null
          starts_on?: string
          status?: string
          target: number
        }
        Update: {
          a_user_id?: string
          b_user_id?: string
          created_at?: string
          created_by?: string
          ends_on?: string
          id?: string
          metric?: string
          responded_at?: string | null
          starts_on?: string
          status?: string
          target?: number
        }
        Relationships: []
      }
      buddy_nudge_log: {
        Row: {
          buddy_id: string
          created_at: string
          day: string
          goal_id: string
          kind: string
          user_id: string
        }
        Insert: {
          buddy_id: string
          created_at?: string
          day?: string
          goal_id: string
          kind: string
          user_id: string
        }
        Update: {
          buddy_id?: string
          created_at?: string
          day?: string
          goal_id?: string
          kind?: string
          user_id?: string
        }
        Relationships: []
      }
      buddy_requests: {
        Row: {
          created_at: string
          from_user_id: string
          id: string
          responded_at: string | null
          status: string
          to_user_id: string
        }
        Insert: {
          created_at?: string
          from_user_id: string
          id?: string
          responded_at?: string | null
          status?: string
          to_user_id: string
        }
        Update: {
          created_at?: string
          from_user_id?: string
          id?: string
          responded_at?: string | null
          status?: string
          to_user_id?: string
        }
        Relationships: []
      }
      celebrated: {
        Row: {
          celebrated_at: string
          event_key: string
          user_id: string
        }
        Insert: {
          celebrated_at?: string
          event_key: string
          user_id: string
        }
        Update: {
          celebrated_at?: string
          event_key?: string
          user_id?: string
        }
        Relationships: []
      }
      content_reports: {
        Row: {
          content_id: string
          content_type: string
          created_at: string
          id: string
          reason: string | null
          reporter_id: string | null
          status: string
        }
        Insert: {
          content_id: string
          content_type: string
          created_at?: string
          id?: string
          reason?: string | null
          reporter_id?: string | null
          status?: string
        }
        Update: {
          content_id?: string
          content_type?: string
          created_at?: string
          id?: string
          reason?: string | null
          reporter_id?: string | null
          status?: string
        }
        Relationships: []
      }
      daily_listening: {
        Row: {
          created_at: string
          day: string
          lecture_ids: string[]
          meaningful: boolean
          seconds_listened: number
          user_id: string
        }
        Insert: {
          created_at?: string
          day: string
          lecture_ids?: string[]
          meaningful?: boolean
          seconds_listened?: number
          user_id: string
        }
        Update: {
          created_at?: string
          day?: string
          lecture_ids?: string[]
          meaningful?: boolean
          seconds_listened?: number
          user_id?: string
        }
        Relationships: []
      }
      featured_lectures: {
        Row: {
          added_by: string | null
          created_at: string
          id: string
          lecture_id: string
          order: number
        }
        Insert: {
          added_by?: string | null
          created_at?: string
          id?: string
          lecture_id: string
          order?: number
        }
        Update: {
          added_by?: string | null
          created_at?: string
          id?: string
          lecture_id?: string
          order?: number
        }
        Relationships: [
          {
            foreignKeyName: "featured_lectures_lecture_id_fkey"
            columns: ["lecture_id"]
            isOneToOne: true
            referencedRelation: "lectures"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback: {
        Row: {
          admin_note: string | null
          category: string
          created_at: string
          device_info: Json
          id: string
          message: string
          resolved_at: string | null
          resolved_by: string | null
          status: string
          user_id: string | null
        }
        Insert: {
          admin_note?: string | null
          category: string
          created_at?: string
          device_info?: Json
          id?: string
          message: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          user_id?: string | null
        }
        Update: {
          admin_note?: string | null
          category?: string
          created_at?: string
          device_info?: Json
          id?: string
          message?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          user_id?: string | null
        }
        Relationships: []
      }
      feedback_messages: {
        Row: {
          author_id: string | null
          body: string
          created_at: string
          cta_label: string | null
          cta_route: string | null
          feedback_id: string
          id: string
          image_path: string | null
          is_admin: boolean
        }
        Insert: {
          author_id?: string | null
          body: string
          created_at?: string
          cta_label?: string | null
          cta_route?: string | null
          feedback_id: string
          id?: string
          image_path?: string | null
          is_admin?: boolean
        }
        Update: {
          author_id?: string | null
          body?: string
          created_at?: string
          cta_label?: string | null
          cta_route?: string | null
          feedback_id?: string
          id?: string
          image_path?: string | null
          is_admin?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "feedback_messages_feedback_id_fkey"
            columns: ["feedback_id"]
            isOneToOne: false
            referencedRelation: "feedback"
            referencedColumns: ["id"]
          },
        ]
      }
      lecture_benefits: {
        Row: {
          body: string
          created_at: string
          id: string
          lecture_id: string
          search_vec: unknown
          status: string
          user_id: string
        }
        Insert: {
          body: string
          created_at?: string
          id?: string
          lecture_id: string
          search_vec?: unknown
          status?: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          lecture_id?: string
          search_vec?: unknown
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lecture_benefits_lecture_id_fkey"
            columns: ["lecture_id"]
            isOneToOne: false
            referencedRelation: "lectures"
            referencedColumns: ["id"]
          },
        ]
      }
      lecture_bookmarks: {
        Row: {
          created_at: string
          id: string
          lecture_id: string
          note: string | null
          position_sec: number
          reviewed_at: string | null
          status: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          lecture_id: string
          note?: string | null
          position_sec: number
          reviewed_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          lecture_id?: string
          note?: string | null
          position_sec?: number
          reviewed_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lecture_bookmarks_lecture_id_fkey"
            columns: ["lecture_id"]
            isOneToOne: false
            referencedRelation: "lectures"
            referencedColumns: ["id"]
          },
        ]
      }
      lecture_notes: {
        Row: {
          body: string
          lecture_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          body?: string
          lecture_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          body?: string
          lecture_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lecture_notes_lecture_id_fkey"
            columns: ["lecture_id"]
            isOneToOne: false
            referencedRelation: "lectures"
            referencedColumns: ["id"]
          },
        ]
      }
      lectures: {
        Row: {
          audio_path: string | null
          audio_size_bytes: number | null
          created_at: string
          duration_sec: number | null
          id: string
          live_session_id: string | null
          notify_on_publish: boolean
          order: number
          review_state: string | null
          search_vec: unknown
          section_id: string | null
          sheikh_id: string | null
          source: string
          status: Database["public"]["Enums"]["lecture_status"]
          title: string
          updated_at: string
        }
        Insert: {
          audio_path?: string | null
          audio_size_bytes?: number | null
          created_at?: string
          duration_sec?: number | null
          id?: string
          live_session_id?: string | null
          notify_on_publish?: boolean
          order?: number
          review_state?: string | null
          search_vec?: unknown
          section_id?: string | null
          sheikh_id?: string | null
          source?: string
          status?: Database["public"]["Enums"]["lecture_status"]
          title: string
          updated_at?: string
        }
        Update: {
          audio_path?: string | null
          audio_size_bytes?: number | null
          created_at?: string
          duration_sec?: number | null
          id?: string
          live_session_id?: string | null
          notify_on_publish?: boolean
          order?: number
          review_state?: string | null
          search_vec?: unknown
          section_id?: string | null
          sheikh_id?: string | null
          source?: string
          status?: Database["public"]["Enums"]["lecture_status"]
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lectures_live_session_id_fkey"
            columns: ["live_session_id"]
            isOneToOne: false
            referencedRelation: "live_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lectures_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lectures_sheikh_id_fkey"
            columns: ["sheikh_id"]
            isOneToOne: false
            referencedRelation: "sheikhs"
            referencedColumns: ["id"]
          },
        ]
      }
      live_buddy_invites: {
        Row: {
          created_at: string
          from_user: string
          session_id: string
          to_user: string
        }
        Insert: {
          created_at?: string
          from_user: string
          session_id: string
          to_user: string
        }
        Update: {
          created_at?: string
          from_user?: string
          session_id?: string
          to_user?: string
        }
        Relationships: [
          {
            foreignKeyName: "live_buddy_invites_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "live_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      live_config: {
        Row: {
          id: boolean
          identity_salt: string
          room_prefix: string
        }
        Insert: {
          id?: boolean
          identity_salt: string
          room_prefix: string
        }
        Update: {
          id?: boolean
          identity_salt?: string
          room_prefix?: string
        }
        Relationships: []
      }
      live_moderation_log: {
        Row: {
          action: string
          actor_user_id: string | null
          created_at: string
          detail: Json
          id: number
          session_id: string
          target_identity: string | null
        }
        Insert: {
          action: string
          actor_user_id?: string | null
          created_at?: string
          detail?: Json
          id?: number
          session_id: string
          target_identity?: string | null
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          created_at?: string
          detail?: Json
          id?: number
          session_id?: string
          target_identity?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "live_moderation_log_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "live_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      live_participants: {
        Row: {
          display_name: string | null
          gender: string
          hidden_name: boolean
          identity: string
          joined_at: string
          left_at: string | null
          present: boolean
          role: string
          session_id: string
          speaking_since: string | null
          spoke_seconds: number
          user_id: string
        }
        Insert: {
          display_name?: string | null
          gender: string
          hidden_name?: boolean
          identity: string
          joined_at?: string
          left_at?: string | null
          present?: boolean
          role?: string
          session_id: string
          speaking_since?: string | null
          spoke_seconds?: number
          user_id: string
        }
        Update: {
          display_name?: string | null
          gender?: string
          hidden_name?: boolean
          identity?: string
          joined_at?: string
          left_at?: string | null
          present?: boolean
          role?: string
          session_id?: string
          speaking_since?: string | null
          spoke_seconds?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "live_participants_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "live_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      live_reminders: {
        Row: {
          created_at: string
          session_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          session_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          session_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "live_reminders_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "live_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      live_sessions: {
        Row: {
          allow_requests: boolean
          created_at: string
          egress_id: string | null
          ended_at: string | null
          host_user_id: string | null
          id: string
          lecture_id: string | null
          lecture_published_at: string | null
          notify_all: boolean
          peak_listeners: number
          raw_backup_key: string | null
          raw_deleted_at: string | null
          raw_path: string | null
          room_name: string
          scheduled_at: string | null
          section_id: string
          share_code: string
          sheikh_id: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["live_status"]
          title: string
          updated_at: string
        }
        Insert: {
          allow_requests?: boolean
          created_at?: string
          egress_id?: string | null
          ended_at?: string | null
          host_user_id?: string | null
          id?: string
          lecture_id?: string | null
          lecture_published_at?: string | null
          notify_all?: boolean
          peak_listeners?: number
          raw_backup_key?: string | null
          raw_deleted_at?: string | null
          raw_path?: string | null
          room_name: string
          scheduled_at?: string | null
          section_id: string
          share_code: string
          sheikh_id?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["live_status"]
          title: string
          updated_at?: string
        }
        Update: {
          allow_requests?: boolean
          created_at?: string
          egress_id?: string | null
          ended_at?: string | null
          host_user_id?: string | null
          id?: string
          lecture_id?: string | null
          lecture_published_at?: string | null
          notify_all?: boolean
          peak_listeners?: number
          raw_backup_key?: string | null
          raw_deleted_at?: string | null
          raw_path?: string | null
          room_name?: string
          scheduled_at?: string | null
          section_id?: string
          share_code?: string
          sheikh_id?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["live_status"]
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "live_sessions_lecture_id_fkey"
            columns: ["lecture_id"]
            isOneToOne: false
            referencedRelation: "lectures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_sessions_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_sessions_sheikh_id_fkey"
            columns: ["sheikh_id"]
            isOneToOne: false
            referencedRelation: "sheikhs"
            referencedColumns: ["id"]
          },
        ]
      }
      media_jobs: {
        Row: {
          attempts: number
          created_at: string
          created_by: string | null
          error: string | null
          finished_at: string | null
          heartbeat_at: string | null
          id: string
          input_key: string
          kind: Database["public"]["Enums"]["media_job_kind"]
          lecture_id: string | null
          live_session_id: string | null
          not_before: string
          output_key: string | null
          progress: number
          publish_on_done: boolean
          started_at: string | null
          status: Database["public"]["Enums"]["media_job_status"]
        }
        Insert: {
          attempts?: number
          created_at?: string
          created_by?: string | null
          error?: string | null
          finished_at?: string | null
          heartbeat_at?: string | null
          id?: string
          input_key: string
          kind: Database["public"]["Enums"]["media_job_kind"]
          lecture_id?: string | null
          live_session_id?: string | null
          not_before?: string
          output_key?: string | null
          progress?: number
          publish_on_done?: boolean
          started_at?: string | null
          status?: Database["public"]["Enums"]["media_job_status"]
        }
        Update: {
          attempts?: number
          created_at?: string
          created_by?: string | null
          error?: string | null
          finished_at?: string | null
          heartbeat_at?: string | null
          id?: string
          input_key?: string
          kind?: Database["public"]["Enums"]["media_job_kind"]
          lecture_id?: string | null
          live_session_id?: string | null
          not_before?: string
          output_key?: string | null
          progress?: number
          publish_on_done?: boolean
          started_at?: string | null
          status?: Database["public"]["Enums"]["media_job_status"]
        }
        Relationships: [
          {
            foreignKeyName: "media_jobs_lecture_id_fkey"
            columns: ["lecture_id"]
            isOneToOne: false
            referencedRelation: "lectures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "media_jobs_live_session_id_fkey"
            columns: ["live_session_id"]
            isOneToOne: false
            referencedRelation: "live_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_prefs: {
        Row: {
          enabled: boolean
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        Insert: {
          enabled?: boolean
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        Update: {
          enabled?: boolean
          type?: Database["public"]["Enums"]["notification_type"]
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string
          created_at: string
          data: Json
          id: string
          read_at: string | null
          title: string
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        Insert: {
          body: string
          created_at?: string
          data?: Json
          id?: string
          read_at?: string | null
          title: string
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          data?: Json
          id?: string
          read_at?: string | null
          title?: string
          type?: Database["public"]["Enums"]["notification_type"]
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          gender: string | null
          id: string
          identity_oath_accepted_at: string | null
          last_opened_at: string | null
          role: Database["public"]["Enums"]["app_role"]
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          gender?: string | null
          id: string
          identity_oath_accepted_at?: string | null
          last_opened_at?: string | null
          role?: Database["public"]["Enums"]["app_role"]
        }
        Update: {
          created_at?: string
          display_name?: string | null
          gender?: string | null
          id?: string
          identity_oath_accepted_at?: string | null
          last_opened_at?: string | null
          role?: Database["public"]["Enums"]["app_role"]
        }
        Relationships: []
      }
      push_tokens: {
        Row: {
          platform: string
          token: string
          updated_at: string
          user_id: string
        }
        Insert: {
          platform?: string
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          platform?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      question_answers: {
        Row: {
          answered_by: string | null
          audio_path: string | null
          body: string | null
          created_at: string
          id: string
          question_id: string
        }
        Insert: {
          answered_by?: string | null
          audio_path?: string | null
          body?: string | null
          created_at?: string
          id?: string
          question_id: string
        }
        Update: {
          answered_by?: string | null
          audio_path?: string | null
          body?: string | null
          created_at?: string
          id?: string
          question_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "question_answers_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
        ]
      }
      questions: {
        Row: {
          answer_audio_path: string | null
          answer_body: string | null
          answered_at: string | null
          answered_by: string | null
          asker_id: string
          audience: string
          body: string
          category: string
          created_at: string
          id: string
          is_anonymous: boolean
          lecture_id: string | null
          scope: string
          search_vec: unknown
          status: string
        }
        Insert: {
          answer_audio_path?: string | null
          answer_body?: string | null
          answered_at?: string | null
          answered_by?: string | null
          asker_id: string
          audience?: string
          body: string
          category?: string
          created_at?: string
          id?: string
          is_anonymous?: boolean
          lecture_id?: string | null
          scope: string
          search_vec?: unknown
          status?: string
        }
        Update: {
          answer_audio_path?: string | null
          answer_body?: string | null
          answered_at?: string | null
          answered_by?: string | null
          asker_id?: string
          audience?: string
          body?: string
          category?: string
          created_at?: string
          id?: string
          is_anonymous?: boolean
          lecture_id?: string | null
          scope?: string
          search_vec?: unknown
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "questions_lecture_id_fkey"
            columns: ["lecture_id"]
            isOneToOne: false
            referencedRelation: "lectures"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_attempt_answers: {
        Row: {
          attempt_id: string
          awarded_points: number | null
          grader_note: string | null
          option_id: string | null
          question_id: string
          text_answer: string | null
        }
        Insert: {
          attempt_id: string
          awarded_points?: number | null
          grader_note?: string | null
          option_id?: string | null
          question_id: string
          text_answer?: string | null
        }
        Update: {
          attempt_id?: string
          awarded_points?: number | null
          grader_note?: string | null
          option_id?: string | null
          question_id?: string
          text_answer?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quiz_attempt_answers_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "quiz_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_attempt_answers_option_id_fkey"
            columns: ["option_id"]
            isOneToOne: false
            referencedRelation: "quiz_options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_attempt_answers_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "quiz_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_attempts: {
        Row: {
          attempt_no: number
          graded_at: string | null
          graded_by: string | null
          grading_status: string | null
          id: string
          passed: boolean | null
          quiz_id: string
          score: number | null
          started_at: string
          submitted_at: string | null
          user_id: string
        }
        Insert: {
          attempt_no?: number
          graded_at?: string | null
          graded_by?: string | null
          grading_status?: string | null
          id?: string
          passed?: boolean | null
          quiz_id: string
          score?: number | null
          started_at?: string
          submitted_at?: string | null
          user_id: string
        }
        Update: {
          attempt_no?: number
          graded_at?: string | null
          graded_by?: string | null
          grading_status?: string | null
          id?: string
          passed?: boolean | null
          quiz_id?: string
          score?: number | null
          started_at?: string
          submitted_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quiz_attempts_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_options: {
        Row: {
          id: string
          is_correct: boolean
          order: number
          question_id: string
          text: string
        }
        Insert: {
          id?: string
          is_correct?: boolean
          order?: number
          question_id: string
          text: string
        }
        Update: {
          id?: string
          is_correct?: boolean
          order?: number
          question_id?: string
          text?: string
        }
        Relationships: [
          {
            foreignKeyName: "quiz_options_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "quiz_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_questions: {
        Row: {
          id: string
          kind: string
          model_answer: string | null
          order: number
          points: number
          quiz_id: string
          text: string
        }
        Insert: {
          id?: string
          kind?: string
          model_answer?: string | null
          order?: number
          points?: number
          quiz_id: string
          text: string
        }
        Update: {
          id?: string
          kind?: string
          model_answer?: string | null
          order?: number
          points?: number
          quiz_id?: string
          text?: string
        }
        Relationships: [
          {
            foreignKeyName: "quiz_questions_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
        ]
      }
      quizzes: {
        Row: {
          availability_mode: string
          available_from: string | null
          available_until: string | null
          home_pinned_at: string | null
          created_at: string
          description: string | null
          id: string
          max_attempts: number | null
          notify_on_publish: boolean
          order: number
          pass_score: number
          section_id: string
          show_correct_answers: boolean
          show_result: boolean
          status: string
          time_limit_sec: number | null
          title: string
          updated_at: string
        }
        Insert: {
          availability_mode?: string
          available_from?: string | null
          available_until?: string | null
          home_pinned_at?: string | null
          created_at?: string
          description?: string | null
          id?: string
          max_attempts?: number | null
          notify_on_publish?: boolean
          order?: number
          pass_score?: number
          section_id: string
          show_correct_answers?: boolean
          show_result?: boolean
          status?: string
          time_limit_sec?: number | null
          title: string
          updated_at?: string
        }
        Update: {
          availability_mode?: string
          available_from?: string | null
          available_until?: string | null
          home_pinned_at?: string | null
          created_at?: string
          description?: string | null
          id?: string
          max_attempts?: number | null
          notify_on_publish?: boolean
          order?: number
          pass_score?: number
          section_id?: string
          show_correct_answers?: boolean
          show_result?: boolean
          status?: string
          time_limit_sec?: number | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "quizzes_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id"]
          },
        ]
      }
      restore_sessions: {
        Row: {
          actor_id: string
          created_at: string
          expires_at: string
          file_name: string | null
          restore_id: string
          status: Database["public"]["Enums"]["restore_session_status"]
        }
        Insert: {
          actor_id: string
          created_at?: string
          expires_at?: string
          file_name?: string | null
          restore_id?: string
          status?: Database["public"]["Enums"]["restore_session_status"]
        }
        Update: {
          actor_id?: string
          created_at?: string
          expires_at?: string
          file_name?: string | null
          restore_id?: string
          status?: Database["public"]["Enums"]["restore_session_status"]
        }
        Relationships: []
      }
      section_follows: {
        Row: {
          created_at: string
          section_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          section_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          section_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "section_follows_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id"]
          },
        ]
      }
      sections: {
        Row: {
          cover_image: string | null
          cover_letter: string
          created_at: string
          description: string | null
          id: string
          order: number
          parent_id: string | null
          search_vec: unknown
          series_status: string | null
          show_header: boolean
          title: string
          updated_at: string
          visibility: string
        }
        Insert: {
          cover_image?: string | null
          cover_letter?: string
          created_at?: string
          description?: string | null
          id?: string
          order?: number
          parent_id?: string | null
          search_vec?: unknown
          series_status?: string | null
          show_header?: boolean
          title: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          cover_image?: string | null
          cover_letter?: string
          created_at?: string
          description?: string | null
          id?: string
          order?: number
          parent_id?: string | null
          search_vec?: unknown
          series_status?: string | null
          show_header?: boolean
          title?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "sections_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id"]
          },
        ]
      }
      sheikhs: {
        Row: {
          bio: string | null
          created_at: string
          id: string
          name: string
          photo_path: string | null
          search_vec: unknown
          user_id: string | null
        }
        Insert: {
          bio?: string | null
          created_at?: string
          id?: string
          name: string
          photo_path?: string | null
          search_vec?: unknown
          user_id?: string | null
        }
        Update: {
          bio?: string | null
          created_at?: string
          id?: string
          name?: string
          photo_path?: string | null
          search_vec?: unknown
          user_id?: string | null
        }
        Relationships: []
      }
      streak_recovery_state: {
        Row: {
          broke_at: string | null
          recovered_at: string | null
          streak_before: number | null
          user_id: string
        }
        Insert: {
          broke_at?: string | null
          recovered_at?: string | null
          streak_before?: number | null
          user_id: string
        }
        Update: {
          broke_at?: string | null
          recovered_at?: string | null
          streak_before?: number | null
          user_id?: string
        }
        Relationships: []
      }
      user_badges: {
        Row: {
          badge_key: string
          earned_at: string
          user_id: string
        }
        Insert: {
          badge_key: string
          earned_at?: string
          user_id: string
        }
        Update: {
          badge_key?: string
          earned_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_lecture_progress: {
        Row: {
          completed: boolean
          completed_at: string | null
          lecture_id: string
          position_sec: number
          updated_at: string
          user_id: string
        }
        Insert: {
          completed?: boolean
          completed_at?: string | null
          lecture_id: string
          position_sec?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          completed?: boolean
          completed_at?: string | null
          lecture_id?: string
          position_sec?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_lecture_progress_lecture_id_fkey"
            columns: ["lecture_id"]
            isOneToOne: false
            referencedRelation: "lectures"
            referencedColumns: ["id"]
          },
        ]
      }
      weekly_goal_state: {
        Row: {
          congrats_sent_at: string | null
          midweek_sent_at: string | null
          twodays_sent_at: string | null
          user_id: string
          week_start: string
        }
        Insert: {
          congrats_sent_at?: string | null
          midweek_sent_at?: string | null
          twodays_sent_at?: string | null
          user_id: string
          week_start: string
        }
        Update: {
          congrats_sent_at?: string | null
          midweek_sent_at?: string | null
          twodays_sent_at?: string | null
          user_id?: string
          week_start?: string
        }
        Relationships: []
      }
      weekly_goals: {
        Row: {
          metric: Database["public"]["Enums"]["goal_metric"]
          target: number
          updated_at: string
          user_id: string
        }
        Insert: {
          metric?: Database["public"]["Enums"]["goal_metric"]
          target?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          metric?: Database["public"]["Enums"]["goal_metric"]
          target?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      live_sessions_public: {
        Row: {
          allow_requests: boolean | null
          created_at: string | null
          ended_at: string | null
          id: string | null
          lecture_id: string | null
          scheduled_at: string | null
          section_id: string | null
          share_code: string | null
          sheikh_id: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["live_status"] | null
          title: string | null
        }
        Relationships: [
          {
            foreignKeyName: "live_sessions_lecture_id_fkey"
            columns: ["lecture_id"]
            isOneToOne: false
            referencedRelation: "lectures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_sessions_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_sessions_sheikh_id_fkey"
            columns: ["sheikh_id"]
            isOneToOne: false
            referencedRelation: "sheikhs"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      add_bookmark: {
        Args: {
          p_lecture_id: string
          p_note?: string
          p_position_sec: number
          p_window_sec?: number
        }
        Returns: string
      }
      add_featured_lecture: {
        Args: { p_lecture_id: string }
        Returns: undefined
      }
      add_lecture_benefit: {
        Args: { p_body: string; p_lecture_id: string }
        Returns: string
      }
      admin_buddy_overview: { Args: never; Returns: Json }
      admin_close_ticket: {
        Args: { p_feedback_id: string }
        Returns: undefined
      }
      admin_dashboard_stats: { Args: never; Returns: Json }
      admin_delete_feedback: {
        Args: { p_feedback_id: string }
        Returns: undefined
      }
      admin_delete_rating: { Args: { p_rating_id: string }; Returns: undefined }
      admin_list_benefits: {
        Args: { p_lecture_id?: string }
        Returns: {
          author_email: string
          author_id: string
          author_name: string
          body: string
          created_at: string
          id: string
          lecture_id: string
          lecture_title: string
          section_title: string
          status: string
        }[]
      }
      admin_list_feedback: {
        Args: { p_status?: string }
        Returns: {
          admin_note: string
          category: string
          created_at: string
          device_info: Json
          id: string
          message: string
          resolved_at: string
          status: string
          user_id: string
          user_name: string
        }[]
      }
      admin_list_ratings: {
        Args: never
        Returns: {
          created_at: string
          id: string
          message: string
          stars: number
          user_id: string
          user_name: string
        }[]
      }
      admin_list_reports: {
        Args: { p_status?: string }
        Returns: {
          author_email: string
          author_id: string
          author_name: string
          content_body: string
          content_id: string
          content_type: string
          created_at: string
          id: string
          reason: string
          reporter_id: string
          reporter_name: string
          status: string
        }[]
      }
      admin_progress_analytics: { Args: never; Returns: Json }
      admin_ratings_summary: {
        Args: never
        Returns: {
          avg_stars: number
          total_ratings: number
        }[]
      }
      admin_reorder_lectures: { Args: { p_ids: string[] }; Returns: undefined }
      admin_reorder_sections: { Args: { p_ids: string[] }; Returns: undefined }
      admin_reply_ticket: {
        Args: {
          p_body: string
          p_cta_label?: string
          p_cta_route?: string
          p_feedback_id: string
          p_image_path?: string
        }
        Returns: string
      }
      admin_set_benefit_status: {
        Args: { p_id: string; p_status: string }
        Returns: undefined
      }
      admin_set_feedback_status: {
        Args: { p_admin_note?: string; p_feedback_id: string; p_status: string }
        Returns: undefined
      }
      admin_set_report_status: {
        Args: { p_report_id: string; p_status: string }
        Returns: undefined
      }
      admin_country_counts: {
        Args: { p_students_only?: boolean }
        Returns: { country: string; users: number }[]
      }
      admin_user_detail: { Args: { p_user_id: string }; Returns: Json }
      admin_user_list: {
        Args: {
          p_country?: string
          p_limit?: number
          p_offset?: number
          p_registered_only?: boolean
          p_search?: string
          p_status?: string
        }
        Returns: {
          banned_until: string
          completed_lectures: number
          created_at: string
          current_streak: number
          display_name: string
          email: string
          gender: string
          id: string
          is_anonymous: boolean
          last_opened_at: string
          last_sign_in_at: string
          passed_quizzes: number
          phone: string
          role: string
          status: string
          total_count: number
          weekly_goal_metric: string
          weekly_goal_target: number
        }[]
      }
      answer_question: {
        Args: {
          p_answer_audio_path?: string
          p_answer_body: string
          p_question_id: string
        }
        Returns: undefined
      }
      apply_meaningful_activity: {
        Args: {
          p_completed: boolean
          p_day: string
          p_lecture_id: string
          p_seconds: number
        }
        Returns: undefined
      }
      app_open: { Args: never; Returns: Json }
      ask_question: {
        Args: {
          p_audience: string
          p_body: string
          p_category?: string
          p_is_anonymous: boolean
          p_lecture_id: string
          p_scope: string
        }
        Returns: string
      }
      backup_excluded_tables: { Args: never; Returns: string[] }
      backup_log_start: {
        Args: {
          p_file_name?: string
          p_operation: Database["public"]["Enums"]["backup_op_type"]
          p_restore_id?: string
          p_restore_mode?: Database["public"]["Enums"]["restore_mode"]
        }
        Returns: string
      }
      backup_log_update: {
        Args: {
          p_app_version?: string
          p_backup_format_version?: string
          p_error_code?: string
          p_error_message?: string
          p_finished?: boolean
          p_id: string
          p_media_bytes?: number
          p_media_count?: number
          p_schema_version?: string
          p_size_bytes?: number
          p_status?: Database["public"]["Enums"]["backup_op_status"]
          p_table_counts?: Json
        }
        Returns: undefined
      }
      backup_schema_fingerprint: { Args: never; Returns: Json }
      backup_table_order: {
        Args: never
        Returns: {
          ord: number
          table_name: string
        }[]
      }
      buddies_of: { Args: { p_user_id: string }; Returns: string[] }
      buddy_count: { Args: { p_user_id: string }; Returns: number }
      buddy_goal_share: {
        Args: {
          p_from: string
          p_metric: string
          p_to: string
          p_user_id: string
        }
        Returns: number
      }
      buddy_of: { Args: { p_user_id: string }; Returns: string }
      can_read_storage_object: { Args: { p_key: string }; Returns: boolean }
      cancel_buddy:
        | { Args: never; Returns: undefined }
        | { Args: { p_buddy_id?: string }; Returns: undefined }
      cancel_buddy_goal: { Args: { p_goal_id: string }; Returns: undefined }
      cancel_buddy_request: {
        Args: { p_request_id: string }
        Returns: undefined
      }
      cancel_live_session: { Args: { p_session: string }; Returns: undefined }
      claim_media_job: {
        Args: {
          p_kinds?: Database["public"]["Enums"]["media_job_kind"][]
        }
        Returns: {
          attempts: number
          created_at: string
          created_by: string | null
          error: string | null
          finished_at: string | null
          heartbeat_at: string | null
          id: string
          input_key: string
          kind: Database["public"]["Enums"]["media_job_kind"]
          lecture_id: string | null
          live_session_id: string | null
          not_before: string
          output_key: string | null
          progress: number
          publish_on_done: boolean
          started_at: string | null
          status: Database["public"]["Enums"]["media_job_status"]
        }[]
      }
      clamp_client_day: { Args: { p_day: string }; Returns: string }
      complete_lecture_transcode: {
        Args: {
          p_duration_sec: number | null
          p_job: string
          p_output_key: string
          p_size_bytes: number | null
        }
        Returns: undefined
      }
      contains_blocked_word: { Args: { p_text: string }; Returns: boolean }
      create_broadcast: {
        Args: {
          p_audio_path?: string
          p_body: string
          p_image_path?: string
          p_link_label?: string
          p_link_url?: string
          p_show_on_home?: boolean
          p_title: string
        }
        Returns: string
      }
      create_buddy_goal: {
        Args: {
          p_buddy_id: string
          p_days: number
          p_metric: string
          p_target: number
        }
        Returns: string
      }
      create_live_lecture: {
        Args: {
          p_duration_sec: number | null
          p_job: string
          p_output_key: string
          p_raw_backup_key: string | null
          p_size_bytes: number | null
        }
        Returns: string
      }
      create_live_session: {
        Args: {
          p_allow_requests?: boolean
          p_notify?: boolean
          p_scheduled_at?: string
          p_section: string
          p_sheikh?: string
          p_title: string
        }
        Returns: string
      }
      delete_broadcast: { Args: { p_id: string }; Returns: undefined }
      delete_own_benefit: { Args: { p_id: string }; Returns: undefined }
      delete_own_question: {
        Args: { p_question_id: string }
        Returns: undefined
      }
      delete_question: { Args: { p_question_id: string }; Returns: undefined }
      dispatch_buddy_nudges: { Args: never; Returns: number }
      dispatch_resume_nudges: { Args: never; Returns: undefined }
      dispatch_streak_reminders: { Args: never; Returns: undefined }
      dispatch_weekly_goal_nudges: { Args: never; Returns: undefined }
      encouragement_phrase: { Args: { p_key: string }; Returns: string }
      enqueue_lecture_transcode: {
        Args: {
          p_input_key: string
          p_lecture: string
          p_publish_on_done?: boolean
        }
        Returns: string
      }
      enqueue_live_recording: {
        Args: { p_egress_id: string; p_raw_path: string; p_room_name: string }
        Returns: string
      }
      export_sequences: {
        Args: never
        Returns: {
          last_value: number
          seq_name: string
        }[]
      }
      export_table: {
        Args: { p_after?: string; p_limit?: number; p_table: string }
        Returns: {
          pk: string
          row_json: Json
        }[]
      }
      export_table_counts: {
        Args: never
        Returns: {
          row_count: number
          table_name: string
        }[]
      }
      fail_media_job: {
        Args: { p_error: string; p_job: string }
        Returns: string
      }
      fanout_to_all: {
        Args: {
          p_body: string
          p_data: Json
          p_title: string
          p_type: Database["public"]["Enums"]["notification_type"]
        }
        Returns: undefined
      }
      fanout_to_all_for_section: {
        Args: {
          p_body: string
          p_data: Json
          p_section_id: string
          p_title: string
          p_type: Database["public"]["Enums"]["notification_type"]
        }
        Returns: undefined
      }
      fanout_to_followers: {
        Args: {
          p_body: string
          p_data: Json
          p_section_id: string
          p_title: string
          p_type: Database["public"]["Enums"]["notification_type"]
        }
        Returns: undefined
      }
      finalize_live_lecture: {
        Args: { p_lecture: string; p_sheikh: string; p_title: string }
        Returns: undefined
      }
      followers_of_section: {
        Args: { p_section_id: string }
        Returns: {
          user_id: string
        }[]
      }
      get_activity_calendar: {
        Args: { p_month: string }
        Returns: {
          benefits_written: number
          day: string
          lessons_completed: number
          level: string
          quizzes_passed: number
          seconds_listened: number
        }[]
      }
      get_attempt_detail: { Args: { p_attempt_id: string }; Returns: Json }
      get_attempt_questions: { Args: { p_attempt_id: string }; Returns: Json }
      get_attempt_result: { Args: { p_attempt_id: string }; Returns: Json }
      get_badge_metrics: {
        Args: never
        Returns: {
          benefit_days: number
          benefits_count: number
          completed_series: number
          has_mastery: boolean
          quizzes_passed: number
        }[]
      }
      get_bookmarks: {
        Args: never
        Returns: {
          created_at: string
          id: string
          lecture_id: string
          lecture_title: string
          note: string
          position_sec: number
          section_id: string
          section_title: string
          status: string
        }[]
      }
      get_broadcast: {
        Args: { p_id: string }
        Returns: {
          audio_path: string
          body: string
          id: string
          image_path: string
          link_label: string
          link_url: string
          published_at: string
          show_on_home: boolean
          title: string
          updated_at: string
        }[]
      }
      get_broadcast_view_counts: {
        Args: never
        Returns: {
          broadcast_id: string
          view_count: number
        }[]
      }
      get_buddies_status: {
        Args: never
        Returns: {
          buddy_id: string
          current_streak: number
          display_name: string
          today_counted: boolean
          week_progress_pct: number
          weekly_goal_met: boolean
        }[]
      }
      get_buddy_goals: {
        Args: never
        Returns: {
          buddy_id: string
          buddy_name: string
          buddy_progress: number
          days_left: number
          ends_on: string
          i_created: boolean
          id: string
          metric: string
          my_progress: number
          starts_on: string
          status: string
          target: number
        }[]
      }
      get_buddy_status: {
        Args: never
        Returns: {
          buddy_id: string
          current_streak: number
          display_name: string
          today_counted: boolean
          week_progress_pct: number
          weekly_goal_met: boolean
        }[]
      }
      get_children_rollups: {
        Args: { p_section_ids: string[] }
        Returns: {
          completed_lectures: number
          section_id: string
          total_lectures: number
        }[]
      }
      get_current_streak: { Args: { p_today?: string }; Returns: number }
      get_featured_lectures: {
        Args: never
        Returns: {
          audio_size_bytes: number
          completed: boolean
          duration_sec: number
          lecture_id: string
          order: number
          position_sec: number
          section_title: string
          sheikh_name: string
          title: string
        }[]
      }
      get_featured_lectures_admin: {
        Args: never
        Returns: {
          duration_sec: number
          lecture_id: string
          order: number
          section_title: string
          sheikh_name: string
          status: string
          title: string
        }[]
      }
      get_harvest: {
        Args: { p_range: string }
        Returns: {
          active_days: number
          benefits_written: number
          completed_lessons: number
          completed_series: number
          quizzes_passed: number
          total_seconds: number
        }[]
      }
      get_home_broadcasts: {
        Args: never
        Returns: {
          body: string
          id: string
          published_at: string
          title: string
        }[]
      }
      get_home_page: { Args: never; Returns: Json }
      get_incoming_buddy_goals: {
        Args: never
        Returns: {
          created_at: string
          days: number
          from_name: string
          id: string
          metric: string
          target: number
        }[]
      }
      get_incoming_buddy_requests: {
        Args: never
        Returns: {
          created_at: string
          from_display_name: string
          id: string
        }[]
      }
      get_journey_map: {
        Args: never
        Returns: {
          completed_lectures: number
          last_activity: string
          next_lecture_id: string
          next_lecture_title: string
          parent_title: string
          section_id: string
          section_title: string
          total_lectures: number
        }[]
      }
      get_journey_summary: {
        Args: { p_today?: string }
        Returns: {
          active_days: number
          completed_lectures: number
          current_streak: number
          longest_streak: number
          total_seconds: number
          week_current: number
          week_metric: Database["public"]["Enums"]["goal_metric"]
          week_target: number
        }[]
      }
      get_lecture_benefits: {
        Args: { p_lecture_id: string }
        Returns: {
          body: string
          created_at: string
          id: string
          is_mine: boolean
        }[]
      }
      get_live_by_code: { Args: { p_code: string }; Returns: Json }
      get_live_now: { Args: never; Returns: Json }
      get_live_participants: {
        Args: { p_session: string }
        Returns: {
          display_name: string
          gender: string
          hidden_name: boolean
          identity: string
          joined_at: string
          left_at: string
          role: string
          spoke_seconds: number
        }[]
      }
      get_my_buddy_id: { Args: never; Returns: string }
      get_my_questions: {
        Args: { p_category?: string; p_lecture_id?: string; p_scope: string }
        Returns: {
          answer_audio_path: string
          answer_body: string
          answered_at: string
          audience: string
          body: string
          category: string
          created_at: string
          id: string
          is_anonymous: boolean
          status: string
        }[]
      }
      get_my_quiz_stats: {
        Args: never
        Returns: {
          attempted: number
          passed: number
        }[]
      }
      get_my_tickets: {
        Args: never
        Returns: {
          admin_replied: boolean
          category: string
          created_at: string
          id: string
          last_activity: string
          message: string
          status: string
        }[]
      }
      get_outgoing_buddy_requests: {
        Args: never
        Returns: {
          created_at: string
          id: string
          to_display_name: string
        }[]
      }
      get_public_questions: {
        Args: { p_category?: string; p_lecture_id?: string; p_scope: string }
        Returns: {
          answer_audio_path: string
          answer_body: string
          answered_at: string
          asker_display: string
          body: string
          category: string
          created_at: string
          id: string
          is_mine: boolean
        }[]
      }
      get_question_answers: {
        Args: { p_question_id: string }
        Returns: {
          answered_by: string
          answerer_name: string
          audio_path: string
          body: string
          created_at: string
          id: string
        }[]
      }
      get_question_inbox: {
        Args: { p_category?: string; p_scope?: string; p_status?: string }
        Returns: {
          answer_audio_path: string
          answer_body: string
          answered_at: string
          asker_display: string
          asker_id: string
          audience: string
          body: string
          category: string
          created_at: string
          id: string
          is_anonymous: boolean
          lecture_id: string
          lecture_title: string
          scope: string
          section_title: string
          status: string
        }[]
      }
      get_quiz_intro: {
        Args: { p_quiz_id: string }
        Returns: {
          attempts_left: number
          attempts_used: number
          availability: string
          available_from: string | null
          available_until: string | null
          best_score: number
          description: string
          id: string
          in_progress_attempt_id: string
          last_result_attempt_id: string
          max_attempts: number
          pass_score: number
          passed: boolean
          pending_review: boolean
          question_count: number
          section_id: string
          section_title: string
          time_limit_sec: number
          title: string
          total_score: number
        }[]
      }
      get_quiz_results_summary: {
        Args: { p_quiz_id: string }
        Returns: {
          avg_score: number
          entered: number
          failed_count: number
          incomplete_count: number
          max_score: number
          min_score: number
          not_taken: number
          passed_count: number
          pending_count: number
        }[]
      }
      get_recent_lectures: {
        Args: { p_limit?: number }
        Returns: {
          audio_size_bytes: number
          completed: boolean
          duration_sec: number
          id: string
          order: number
          position_sec: number
          sheikh_name: string
          title: string
        }[]
      }
      get_resume_card: {
        Args: never
        Returns: {
          breadcrumb: string[]
          completed: boolean
          duration_sec: number
          lecture_id: string
          lecture_title: string
          lesson_order: number
          next_lecture_id: string
          next_lecture_title: string
          position_sec: number
          section_completed: number
          section_id: string
          section_total: number
          updated_at: string
        }[]
      }
      get_section_page: { Args: { p_section_id: string }; Returns: Json }
      grade_quiz_attempt: {
        Args: { p_attempt_id: string; p_grades: Json }
        Returns: Json
      }
      hifz_social: { Args: { p: Json }; Returns: Json }
      hifz_sync: { Args: { p: Json }; Returns: Json }
      quran_companion_search: { Args: { p_q: string }; Returns: { id: string; name: string }[] }
      list_pending_gradings: {
        Args: never
        Returns: {
          attempt_id: string
          attempt_no: number
          display_name: string
          quiz_id: string
          quiz_title: string
          section_title: string
          submitted_at: string
          written_count: number
        }[]
      }
      get_section_quizzes: {
        Args: { p_section_id: string }
        Returns: {
          attempts_left: number
          attempts_used: number
          availability: string
          available_from: string | null
          available_until: string | null
          best_score: number
          description: string
          id: string
          in_progress_attempt_id: string
          last_result_attempt_id: string
          max_attempts: number
          pass_score: number
          passed: boolean
          pending_review: boolean
          question_count: number
          sort_order: number
          time_limit_sec: number
          title: string
          total_score: number
        }[]
      }
      get_section_rollup: {
        Args: { p_section_id: string }
        Returns: {
          completed_lectures: number
          sheikh_names: string[]
          total_lectures: number
        }[]
      }
      get_sections_flat: {
        Args: never
        Returns: {
          depth: number
          id: string
          ord: number
          parent_id: string
          path: string[]
          title: string
        }[]
      }
      get_series_benefits: {
        Args: { p_section_id: string }
        Returns: {
          body: string
          created_at: string
          id: string
          is_mine: boolean
          lecture_id: string
          lecture_order: number
          lecture_title: string
        }[]
      }
      get_series_completion_summary: {
        Args: { p_section_id: string }
        Returns: {
          benefits_count: number
          bookmarks_count: number
          completed_at: string
          completed_lectures: number
          listening_seconds: number
          notes_count: number
          quiz_attempts: number
          quiz_best_total: number
          quiz_points_total: number
          quizzes_taken: number
          started_at: string
          total_lectures: number
        }[]
      }
      get_streak_status: {
        Args: { p_today?: string }
        Returns: {
          current_streak: number
          recovery_available: boolean
          recovery_days_left: number
          today_counted: boolean
        }[]
      }
      get_ticket_thread: {
        Args: { p_feedback_id: string }
        Returns: {
          body: string
          created_at: string
          cta_label: string
          cta_route: string
          id: string
          image_path: string
          is_admin: boolean
        }[]
      }
      get_week_progress: {
        Args: { p_today?: string }
        Returns: {
          current: number
          metric: Database["public"]["Enums"]["goal_metric"]
          target: number
        }[]
      }
      is_admin: { Args: never; Returns: boolean }
      is_content_manager: { Args: never; Returns: boolean }
      is_moderator: { Args: never; Returns: boolean }
      is_quiz_manager: { Args: never; Returns: boolean }
      live_gender_code: { Args: { p_gender: string }; Returns: string }
      live_identity: { Args: { p_session: string; p_user: string }; Returns: string }
      live_job_naming: {
        Args: { p_job: string }
        Returns: {
          room_name: string
          section_title: string
          title: string
        }[]
      }
      live_raws_due_for_deletion: {
        Args: never
        Returns: {
          raw_backup_key: string
          raw_path: string
          session_id: string
        }[]
      }
      live_room_event: {
        Args: {
          p_event: string
          p_identity?: string
          p_num_participants?: number
          p_room_name: string
        }
        Returns: Json
      }
      mark_live_raw_deleted: { Args: { p_session: string }; Returns: undefined }
      quiz_availability: {
        Args: { p_mode: string; p_from: string | null; p_until: string | null }
        Returns: string
      }
      is_restore_session_active: {
        Args: { p_restore_id: string }
        Returns: boolean
      }
      is_sheikh: { Args: never; Returns: boolean }
      is_staff_viewer: { Args: never; Returns: boolean }
      lecture_visible_to_viewer: {
        Args: { p_lecture_id: string }
        Returns: boolean
      }
      list_quiz_result_rows: {
        Args: { p_quiz_id: string }
        Returns: {
          attempts_used: number
          best_score: number
          display_name: string
          last_attempt_at: string
          last_attempt_id: string
          status: string
          user_id: string
        }[]
      }
      quiz_result_payload: { Args: { p_attempt_id: string }; Returns: Json }
      record_broadcast_view: { Args: { p_id: string }; Returns: undefined }
      record_daily_listening: {
        Args: { p_lecture_id: string; p_seconds: number }
        Returns: undefined
      }
      record_meaningful_activity: {
        Args: { p_completed?: boolean; p_lecture_id: string; p_seconds: number }
        Returns: undefined
      }
      remove_featured_lecture: {
        Args: { p_lecture_id: string }
        Returns: undefined
      }
      reorder_featured_lectures: {
        Args: { p_lecture_ids: string[] }
        Returns: undefined
      }
      report_content: {
        Args: {
          p_content_id: string
          p_content_type: string
          p_reason?: string
        }
        Returns: string
      }
      respond_buddy_goal: {
        Args: { p_accept: boolean; p_goal_id: string }
        Returns: undefined
      }
      respond_buddy_request: {
        Args: { p_accept: boolean; p_request_id: string }
        Returns: undefined
      }
      restore_tables: {
        Args: {
          p_mode?: Database["public"]["Enums"]["restore_mode"]
          p_payload: Json
        }
        Returns: {
          out_expected: number
          out_restored: number
          out_table: string
        }[]
      }
      retry_live_recording: { Args: { p_session: string }; Returns: string }
      reveal_question_author: {
        Args: { p_question_id: string }
        Returns: string
      }
      save_activity: {
        Args: {
          p_completed: boolean
          p_day?: string
          p_delta_sec: number
          p_duration_sec: number
          p_is_replay?: boolean
          p_lecture_id: string
          p_position_sec: number
        }
        Returns: undefined
      }
      save_quiz_answer: {
        Args: {
          p_attempt_id: string
          p_option_id: string
          p_question_id: string
        }
        Returns: undefined
      }
      phone_registration_conflict: { Args: { p_phone: string }; Returns: boolean }
      get_quiz_integrity: { Args: { p_quiz_id: string }; Returns: Json }
      finalize_quiz_attempt: {
        Args: {
          p_answers: Json
          p_attempt_id: string
          p_client_finished_at?: string
        }
        Returns: Json
      }
      save_quiz_text_answer: {
        Args: {
          p_attempt_id: string
          p_question_id: string
          p_text: string
        }
        Returns: undefined
      }
      search_buddy_candidates: {
        Args: { p_search: string }
        Returns: {
          current_streak: number
          display_name: string
          id: string
        }[]
      }
      search_content: { Args: { p_search: string }; Returns: Json }
      section_visible_to_viewer: {
        Args: { p_gender: string; p_section_id: string }
        Returns: boolean
      }
      send_buddy_request: { Args: { p_to_user_id: string }; Returns: undefined }
      send_encouragement: {
        Args: { p_phrase_key: string; p_to_user_id: string }
        Returns: undefined
      }
      set_app_config: {
        Args: { p_key: string; p_value: string }
        Returns: undefined
      }
      set_bookmark_status: {
        Args: { p_id: string; p_reviewed: boolean }
        Returns: undefined
      }
      set_live_session_status: {
        Args: {
          p_egress_id?: string
          p_session: string
          p_status: Database["public"]["Enums"]["live_status"]
        }
        Returns: {
          allow_requests: boolean
          created_at: string
          egress_id: string | null
          ended_at: string | null
          host_user_id: string | null
          id: string
          lecture_id: string | null
          lecture_published_at: string | null
          notify_all: boolean
          peak_listeners: number
          raw_backup_key: string | null
          raw_deleted_at: string | null
          raw_path: string | null
          room_name: string
          scheduled_at: string | null
          section_id: string
          share_code: string
          sheikh_id: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["live_status"]
          title: string
          updated_at: string
        }
      }
      set_own_profile: {
        Args: {
          p_display_name?: string
          p_gender?: string
          p_oath_accepted?: boolean
        }
        Returns: undefined
      }
      set_question_audience: {
        Args: { p_audience: string; p_question_id: string }
        Returns: undefined
      }
      set_question_hidden: {
        Args: { p_hidden: boolean; p_question_id: string }
        Returns: undefined
      }
      set_restore_session_status: {
        Args: {
          p_restore_id: string
          p_status: Database["public"]["Enums"]["restore_session_status"]
        }
        Returns: undefined
      }
      settle_buddy_goals: { Args: never; Returns: number }
      start_quiz_attempt: { Args: { p_quiz_id: string; p_integrity_version?: number }; Returns: string }
      start_restore_session: { Args: { p_file_name?: string }; Returns: string }
      streak_for_user: {
        Args: { p_today?: string; p_user_id: string }
        Returns: number
      }
      student_reply_ticket: {
        Args: { p_body: string; p_feedback_id: string }
        Returns: string
      }
      submit_feedback: {
        Args: { p_category: string; p_device_info?: Json; p_message: string }
        Returns: string
      }
      submit_quiz_attempt: { Args: { p_attempt_id: string }; Returns: Json }
      submit_rating: {
        Args: { p_message?: string; p_stars: number }
        Returns: undefined
      }
      touch_last_opened: { Args: never; Returns: undefined }
      touch_media_job: {
        Args: { p_job: string; p_progress: number | null }
        Returns: boolean
      }
      try_claim_celebration: { Args: { p_key: string }; Returns: boolean }
      try_claim_goal_congrats: { Args: { p_today?: string }; Returns: boolean }
      update_bookmark_note: {
        Args: { p_id: string; p_note: string }
        Returns: undefined
      }
      update_broadcast: {
        Args: {
          p_audio_path?: string
          p_body: string
          p_id: string
          p_image_path?: string
          p_link_label?: string
          p_link_url?: string
          p_show_on_home: boolean
          p_title: string
        }
        Returns: undefined
      }
      update_own_question: {
        Args: {
          p_audience: string
          p_body: string
          p_category: string
          p_id: string
        }
        Returns: undefined
      }
      web_prefix_tsquery: { Args: { p_search: string }; Returns: unknown }
      week_progress_for_user: {
        Args: { p_user_id: string }
        Returns: {
          current: number
          metric: Database["public"]["Enums"]["goal_metric"]
          target: number
        }[]
      }
    }
    Enums: {
      app_role: "student" | "admin" | "publisher" | "sheikh"
      attachment_type: "pdf" | "book" | "transcript" | "image" | "link"
      backup_op_status:
        | "pending"
        | "running"
        | "validating"
        | "uploading"
        | "restoring"
        | "verifying"
        | "success"
        | "failed"
        | "cancelled"
      backup_op_type: "backup" | "restore"
      goal_metric: "lectures" | "minutes"
      lecture_status: "draft" | "published"
      live_status:
        | "scheduled"
        | "green"
        | "live"
        | "ended"
        | "processing"
        | "ready"
        | "failed"
        | "cancelled"
      media_job_kind: "lecture_transcode" | "live_recording"
      media_job_status: "queued" | "running" | "done" | "failed"
      notification_type:
        | "new_lecture"
        | "new_attachment"
        | "new_quiz"
        | "resume_reminder"
        | "resume_series"
        | "completion_praise"
        | "daily_reminder"
        | "noncompletion_gentle"
        | "weekly_goal"
        | "buddy_activity"
        | "buddy_request"
        | "question_received"
        | "question_answered"
        | "streak_reminder"
        | "beneficial_reminder"
        | "content_reported"
        | "feedback_received"
      restore_mode: "full_replace" | "merge"
      restore_session_status:
        | "open"
        | "staged"
        | "validated"
        | "activated"
        | "completed"
        | "failed"
        | "expired"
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
  public: {
    Enums: {
      app_role: ["student", "admin", "publisher", "sheikh"],
      attachment_type: ["pdf", "book", "transcript", "image", "link"],
      backup_op_status: [
        "pending",
        "running",
        "validating",
        "uploading",
        "restoring",
        "verifying",
        "success",
        "failed",
        "cancelled",
      ],
      backup_op_type: ["backup", "restore"],
      goal_metric: ["lectures", "minutes"],
      lecture_status: ["draft", "published"],
      live_status: [
        "scheduled",
        "green",
        "live",
        "ended",
        "processing",
        "ready",
        "failed",
        "cancelled",
      ],
      media_job_kind: ["lecture_transcode", "live_recording"],
      media_job_status: ["queued", "running", "done", "failed"],
      notification_type: [
        "new_lecture",
        "new_attachment",
        "new_quiz",
        "resume_reminder",
        "resume_series",
        "completion_praise",
        "daily_reminder",
        "noncompletion_gentle",
        "weekly_goal",
        "buddy_activity",
        "buddy_request",
        "question_received",
        "question_answered",
        "streak_reminder",
        "beneficial_reminder",
        "content_reported",
        "feedback_received",
      ],
      restore_mode: ["full_replace", "merge"],
      restore_session_status: [
        "open",
        "staged",
        "validated",
        "activated",
        "completed",
        "failed",
        "expired",
      ],
    },
  },
} as const
