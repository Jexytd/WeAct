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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      approval_actions: {
        Row: {
          action: Database["public"]["Enums"]["approval_action_kind"]
          actor_id: string | null
          created_at: string
          id: number
          note: string | null
          request_id: string
          step_id: string | null
          step_order: number | null
        }
        ComputedFields: never
        Insert: {
          action: Database["public"]["Enums"]["approval_action_kind"]
          actor_id?: string | null
          created_at?: string
          id?: never
          note?: string | null
          request_id: string
          step_id?: string | null
          step_order?: number | null
        }
        Update: {
          action?: Database["public"]["Enums"]["approval_action_kind"]
          actor_id?: string | null
          created_at?: string
          id?: never
          note?: string | null
          request_id?: string
          step_id?: string | null
          step_order?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "approval_actions_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approval_actions_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "approval_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approval_actions_step_id_fkey"
            columns: ["step_id"]
            isOneToOne: false
            referencedRelation: "approval_request_steps"
            referencedColumns: ["id"]
          },
        ]
      }
      approval_attachments: {
        Row: {
          created_at: string
          file_name: string
          file_path: string
          id: string
          mime_type: string
          request_id: string
          size: number
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          file_path: string
          id?: string
          mime_type: string
          request_id: string
          size: number
          uploaded_by: string
        }
        Update: {
          created_at?: string
          file_name?: string
          file_path?: string
          id?: string
          mime_type?: string
          request_id?: string
          size?: number
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "approval_attachments_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "approval_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approval_attachments_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      approval_flow_steps: {
        Row: {
          approver_type: Database["public"]["Enums"]["approval_approver_type"]
          created_at: string
          flow_id: string
          id: string
          name: string
          position_id: string | null
          specific_user_id: string | null
          step_order: number
        }
        ComputedFields: never
        Insert: {
          approver_type: Database["public"]["Enums"]["approval_approver_type"]
          created_at?: string
          flow_id: string
          id?: string
          name: string
          position_id?: string | null
          specific_user_id?: string | null
          step_order: number
        }
        Update: {
          approver_type?: Database["public"]["Enums"]["approval_approver_type"]
          created_at?: string
          flow_id?: string
          id?: string
          name?: string
          position_id?: string | null
          specific_user_id?: string | null
          step_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "approval_flow_steps_flow_id_fkey"
            columns: ["flow_id"]
            isOneToOne: false
            referencedRelation: "approval_flows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approval_flow_steps_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approval_flow_steps_specific_user_id_fkey"
            columns: ["specific_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      approval_flows: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean
          name: string
          subject_type: string
          unit_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          subject_type?: string
          unit_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          subject_type?: string
          unit_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "approval_flows_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approval_flows_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      approval_request_steps: {
        Row: {
          activated_at: string | null
          approver_id: string
          approver_position: string | null
          approver_type: Database["public"]["Enums"]["approval_approver_type"]
          approver_unit_id: string | null
          approver_unit_name: string | null
          decided_at: string | null
          id: string
          name: string
          note: string | null
          request_id: string
          status: Database["public"]["Enums"]["approval_step_status"]
          step_order: number
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          approver_id: string
          approver_position?: string | null
          approver_type: Database["public"]["Enums"]["approval_approver_type"]
          approver_unit_id?: string | null
          approver_unit_name?: string | null
          decided_at?: string | null
          id?: string
          name: string
          note?: string | null
          request_id: string
          status?: Database["public"]["Enums"]["approval_step_status"]
          step_order: number
        }
        Update: {
          activated_at?: string | null
          approver_id?: string
          approver_position?: string | null
          approver_type?: Database["public"]["Enums"]["approval_approver_type"]
          approver_unit_id?: string | null
          approver_unit_name?: string | null
          decided_at?: string | null
          id?: string
          name?: string
          note?: string | null
          request_id?: string
          status?: Database["public"]["Enums"]["approval_step_status"]
          step_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "approval_request_steps_approver_id_fkey"
            columns: ["approver_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approval_request_steps_approver_unit_id_fkey"
            columns: ["approver_unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approval_request_steps_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "approval_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      approval_requests: {
        Row: {
          code: string
          completed_at: string | null
          created_at: string
          current_step_order: number | null
          description: string
          flow_id: string
          flow_name: string
          id: string
          requester_id: string
          status: Database["public"]["Enums"]["approval_status"]
          subject_id: string | null
          subject_label: string | null
          subject_type: string
          subject_version_id: string | null
          submitted_at: string | null
          title: string
          unit_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code?: string
          completed_at?: string | null
          created_at?: string
          current_step_order?: number | null
          description?: string
          flow_id: string
          flow_name: string
          id?: string
          requester_id: string
          status?: Database["public"]["Enums"]["approval_status"]
          subject_id?: string | null
          subject_label?: string | null
          subject_type?: string
          subject_version_id?: string | null
          submitted_at?: string | null
          title: string
          unit_id: string
          updated_at?: string
        }
        Update: {
          code?: string
          completed_at?: string | null
          created_at?: string
          current_step_order?: number | null
          description?: string
          flow_id?: string
          flow_name?: string
          id?: string
          requester_id?: string
          status?: Database["public"]["Enums"]["approval_status"]
          subject_id?: string | null
          subject_label?: string | null
          subject_type?: string
          subject_version_id?: string | null
          submitted_at?: string | null
          title?: string
          unit_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "approval_requests_flow_id_fkey"
            columns: ["flow_id"]
            isOneToOne: false
            referencedRelation: "approval_flows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approval_requests_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approval_requests_subject_version_id_fkey"
            columns: ["subject_version_id"]
            isOneToOne: false
            referencedRelation: "document_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approval_requests_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          actor_name: string | null
          actor_unit_id: string | null
          changed_fields: string[] | null
          entity_id: string | null
          entity_type: string
          id: number
          ip_address: unknown
          is_sensitive: boolean
          new_values: Json | null
          occurred_at: string
          old_values: Json | null
          prev_hash: string | null
          row_hash: string
          unit_id: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_name?: string | null
          actor_unit_id?: string | null
          changed_fields?: string[] | null
          entity_id?: string | null
          entity_type: string
          id?: never
          ip_address?: unknown
          is_sensitive?: boolean
          new_values?: Json | null
          occurred_at?: string
          old_values?: Json | null
          prev_hash?: string | null
          row_hash: string
          unit_id?: string | null
          user_agent?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_name?: string | null
          actor_unit_id?: string | null
          changed_fields?: string[] | null
          entity_id?: string | null
          entity_type?: string
          id?: never
          ip_address?: unknown
          is_sensitive?: boolean
          new_values?: Json | null
          occurred_at?: string
          old_values?: Json | null
          prev_hash?: string | null
          row_hash?: string
          unit_id?: string | null
          user_agent?: string | null
        }
        Relationships: []
      }
      audit_viewers: {
        Row: {
          created_at: string
          created_by: string | null
          scope_unit_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          scope_unit_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          scope_unit_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_viewers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_viewers_scope_unit_id_fkey"
            columns: ["scope_unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_viewers_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      disposition_events: {
        Row: {
          actor_id: string | null
          created_at: string
          disposition_id: string | null
          id: number
          letter_id: string
          note: string | null
          recipient_id: string | null
          type: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          disposition_id?: string | null
          id?: never
          letter_id: string
          note?: string | null
          recipient_id?: string | null
          type: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          disposition_id?: string | null
          id?: never
          letter_id?: string
          note?: string | null
          recipient_id?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "disposition_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disposition_events_disposition_id_fkey"
            columns: ["disposition_id"]
            isOneToOne: false
            referencedRelation: "dispositions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disposition_events_letter_id_fkey"
            columns: ["letter_id"]
            isOneToOne: false
            referencedRelation: "incoming_letters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disposition_events_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "disposition_recipients"
            referencedColumns: ["id"]
          },
        ]
      }
      disposition_instruction_links: {
        Row: {
          disposition_id: string
          instruction_id: string
        }
        ComputedFields: never
        Insert: {
          disposition_id: string
          instruction_id: string
        }
        Update: {
          disposition_id?: string
          instruction_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "disposition_instruction_links_disposition_id_fkey"
            columns: ["disposition_id"]
            isOneToOne: false
            referencedRelation: "dispositions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disposition_instruction_links_instruction_id_fkey"
            columns: ["instruction_id"]
            isOneToOne: false
            referencedRelation: "disposition_instructions"
            referencedColumns: ["id"]
          },
        ]
      }
      disposition_instructions: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      disposition_recipients: {
        Row: {
          completion_note: string | null
          created_at: string
          disposition_id: string
          done_at: string | null
          id: string
          read_at: string | null
          recipient_id: string
          status: Database["public"]["Enums"]["disposition_recipient_status"]
          task_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completion_note?: string | null
          created_at?: string
          disposition_id: string
          done_at?: string | null
          id?: string
          read_at?: string | null
          recipient_id: string
          status?: Database["public"]["Enums"]["disposition_recipient_status"]
          task_id?: string | null
          updated_at?: string
        }
        Update: {
          completion_note?: string | null
          created_at?: string
          disposition_id?: string
          done_at?: string | null
          id?: string
          read_at?: string | null
          recipient_id?: string
          status?: Database["public"]["Enums"]["disposition_recipient_status"]
          task_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "disposition_recipients_disposition_id_fkey"
            columns: ["disposition_id"]
            isOneToOne: false
            referencedRelation: "dispositions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disposition_recipients_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disposition_recipients_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      dispositions: {
        Row: {
          completed_at: string | null
          created_at: string
          due_date: string
          giver_id: string
          id: string
          letter_id: string
          note: string
          parent_id: string | null
          status: Database["public"]["Enums"]["disposition_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          due_date: string
          giver_id: string
          id?: string
          letter_id: string
          note: string
          parent_id?: string | null
          status?: Database["public"]["Enums"]["disposition_status"]
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          due_date?: string
          giver_id?: string
          id?: string
          letter_id?: string
          note?: string
          parent_id?: string | null
          status?: Database["public"]["Enums"]["disposition_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dispositions_giver_id_fkey"
            columns: ["giver_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispositions_letter_id_fkey"
            columns: ["letter_id"]
            isOneToOne: false
            referencedRelation: "incoming_letters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispositions_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "dispositions"
            referencedColumns: ["id"]
          },
        ]
      }
      doc_folders: {
        Row: {
          created_at: string
          created_by: string
          id: string
          name: string
          parent_id: string | null
          unit_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          name: string
          parent_id?: string | null
          unit_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          parent_id?: string | null
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "doc_folders_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "doc_folders_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "doc_folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "doc_folders_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      document_versions: {
        Row: {
          created_at: string
          document_id: string
          file_name: string
          file_path: string
          id: string
          mime_type: string
          note: string | null
          size: number
          uploaded_by: string
          version_number: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          document_id: string
          file_name: string
          file_path: string
          id?: string
          mime_type: string
          note?: string | null
          size: number
          uploaded_by: string
          version_number: number
        }
        Update: {
          created_at?: string
          document_id?: string
          file_name?: string
          file_path?: string
          id?: string
          mime_type?: string
          note?: string | null
          size?: number
          uploaded_by?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "document_versions_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_versions_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          created_at: string
          created_by: string
          current_version_id: string | null
          deleted_at: string | null
          description: string | null
          folder_id: string
          id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          current_version_id?: string | null
          deleted_at?: string | null
          description?: string | null
          folder_id: string
          id?: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          current_version_id?: string | null
          deleted_at?: string | null
          description?: string | null
          folder_id?: string
          id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "documents_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_current_version_fkey"
            columns: ["current_version_id"]
            isOneToOne: false
            referencedRelation: "document_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "doc_folders"
            referencedColumns: ["id"]
          },
        ]
      }
      drive_file_versions: {
        Row: {
          created_at: string
          file_id: string
          file_name: string
          id: string
          mime_type: string
          note: string | null
          size: number
          storage_bucket: string
          storage_path: string
          uploaded_by: string
          version_number: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_id: string
          file_name: string
          id?: string
          mime_type: string
          note?: string | null
          size: number
          storage_bucket?: string
          storage_path: string
          uploaded_by: string
          version_number: number
        }
        Update: {
          created_at?: string
          file_id?: string
          file_name?: string
          id?: string
          mime_type?: string
          note?: string | null
          size?: number
          storage_bucket?: string
          storage_path?: string
          uploaded_by?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "drive_file_versions_file_id_fkey"
            columns: ["file_id"]
            isOneToOne: false
            referencedRelation: "drive_files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drive_file_versions_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      drive_files: {
        Row: {
          created_at: string
          current_version_id: string | null
          deleted_at: string | null
          deleted_batch_id: string | null
          deleted_by: string | null
          description: string | null
          folder_id: string
          id: string
          name: string
          owner_id: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          current_version_id?: string | null
          deleted_at?: string | null
          deleted_batch_id?: string | null
          deleted_by?: string | null
          description?: string | null
          folder_id: string
          id?: string
          name: string
          owner_id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          current_version_id?: string | null
          deleted_at?: string | null
          deleted_batch_id?: string | null
          deleted_by?: string | null
          description?: string | null
          folder_id?: string
          id?: string
          name?: string
          owner_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "drive_files_current_version_fkey"
            columns: ["current_version_id"]
            isOneToOne: false
            referencedRelation: "drive_file_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drive_files_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drive_files_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "drive_folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drive_files_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drive_files_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "drive_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      drive_folder_closure: {
        Row: {
          ancestor_id: string
          depth: number
          descendant_id: string
        }
        ComputedFields: never
        Insert: {
          ancestor_id: string
          depth: number
          descendant_id: string
        }
        Update: {
          ancestor_id?: string
          depth?: number
          descendant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "drive_folder_closure_ancestor_id_fkey"
            columns: ["ancestor_id"]
            isOneToOne: false
            referencedRelation: "drive_folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drive_folder_closure_descendant_id_fkey"
            columns: ["descendant_id"]
            isOneToOne: false
            referencedRelation: "drive_folders"
            referencedColumns: ["id"]
          },
        ]
      }
      drive_folders: {
        Row: {
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_batch_id: string | null
          deleted_by: string | null
          description: string | null
          id: string
          inherits_permissions: boolean
          name: string
          parent_id: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_batch_id?: string | null
          deleted_by?: string | null
          description?: string | null
          id?: string
          inherits_permissions?: boolean
          name: string
          parent_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_batch_id?: string | null
          deleted_by?: string | null
          description?: string | null
          id?: string
          inherits_permissions?: boolean
          name?: string
          parent_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "drive_folders_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drive_folders_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drive_folders_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "drive_folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drive_folders_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "drive_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      drive_migration_conflicts: {
        Row: {
          created_at: string
          folder_id: string | null
          id: number
          new_name: string
          original_name: string
          source: string
          source_id: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          folder_id?: string | null
          id?: never
          new_name: string
          original_name: string
          source: string
          source_id: string
          workspace_id?: string | null
        }
        Update: {
          created_at?: string
          folder_id?: string | null
          id?: never
          new_name?: string
          original_name?: string
          source?: string
          source_id?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "drive_migration_conflicts_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "drive_folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drive_migration_conflicts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "drive_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      drive_migration_runs: {
        Row: {
          conflicts: number
          id: number
          report: NonNullable<Json>
          run_at: string
        }
        ComputedFields: never
        Insert: {
          conflicts?: number
          id?: never
          report: NonNullable<Json>
          run_at?: string
        }
        Update: {
          conflicts?: number
          id?: never
          report?: NonNullable<Json>
          run_at?: string
        }
        Relationships: []
      }
      drive_permissions: {
        Row: {
          created_at: string
          file_id: string | null
          folder_id: string | null
          granted_by: string | null
          id: string
          principal_id: string | null
          principal_type: Database["public"]["Enums"]["drive_principal_type"]
          role: Database["public"]["Enums"]["drive_role"]
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_id?: string | null
          folder_id?: string | null
          granted_by?: string | null
          id?: string
          principal_id?: string | null
          principal_type: Database["public"]["Enums"]["drive_principal_type"]
          role: Database["public"]["Enums"]["drive_role"]
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          file_id?: string | null
          folder_id?: string | null
          granted_by?: string | null
          id?: string
          principal_id?: string | null
          principal_type?: Database["public"]["Enums"]["drive_principal_type"]
          role?: Database["public"]["Enums"]["drive_role"]
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "drive_permissions_file_id_fkey"
            columns: ["file_id"]
            isOneToOne: false
            referencedRelation: "drive_files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drive_permissions_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "drive_folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drive_permissions_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drive_permissions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "drive_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      drive_recent: {
        Row: {
          file_id: string
          opened_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          file_id: string
          opened_at?: string
          user_id: string
        }
        Update: {
          file_id?: string
          opened_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "drive_recent_file_id_fkey"
            columns: ["file_id"]
            isOneToOne: false
            referencedRelation: "drive_files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drive_recent_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      drive_stars: {
        Row: {
          created_at: string
          file_id: string | null
          folder_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_id?: string | null
          folder_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          file_id?: string | null
          folder_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "drive_stars_file_id_fkey"
            columns: ["file_id"]
            isOneToOne: false
            referencedRelation: "drive_files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drive_stars_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "drive_folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drive_stars_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      drive_workspaces: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          kind: Database["public"]["Enums"]["drive_workspace_kind"]
          name: string
          team_id: string | null
          unit_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          kind: Database["public"]["Enums"]["drive_workspace_kind"]
          name: string
          team_id?: string | null
          unit_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          kind?: Database["public"]["Enums"]["drive_workspace_kind"]
          name?: string
          team_id?: string | null
          unit_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "drive_workspaces_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drive_workspaces_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      incoming_letter_contents: {
        Row: {
          letter_id: string
          subject: string
          summary: string | null
        }
        ComputedFields: never
        Insert: {
          letter_id: string
          subject: string
          summary?: string | null
        }
        Update: {
          letter_id?: string
          subject?: string
          summary?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "incoming_letter_contents_letter_id_fkey"
            columns: ["letter_id"]
            isOneToOne: true
            referencedRelation: "incoming_letters"
            referencedColumns: ["id"]
          },
        ]
      }
      incoming_letter_files: {
        Row: {
          created_at: string
          file_name: string
          file_path: string
          id: string
          letter_id: string
          mime_type: string
          size: number
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          file_path: string
          id?: string
          letter_id: string
          mime_type: string
          size: number
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          file_name?: string
          file_path?: string
          id?: string
          letter_id?: string
          mime_type?: string
          size?: number
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "incoming_letter_files_letter_id_fkey"
            columns: ["letter_id"]
            isOneToOne: false
            referencedRelation: "incoming_letters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incoming_letter_files_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      incoming_letters: {
        Row: {
          agenda_number: string
          archived_at: string | null
          classification: Database["public"]["Enums"]["letter_classification"]
          completed_at: string | null
          created_at: string
          destination_unit_id: string
          first_addressee_id: string
          id: string
          letter_date: string
          letter_number: string
          received_date: string
          registrar_id: string
          sender: string
          status: Database["public"]["Enums"]["incoming_letter_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agenda_number?: string
          archived_at?: string | null
          classification?: Database["public"]["Enums"]["letter_classification"]
          completed_at?: string | null
          created_at?: string
          destination_unit_id: string
          first_addressee_id: string
          id?: string
          letter_date: string
          letter_number: string
          received_date: string
          registrar_id: string
          sender: string
          status?: Database["public"]["Enums"]["incoming_letter_status"]
          updated_at?: string
        }
        Update: {
          agenda_number?: string
          archived_at?: string | null
          classification?: Database["public"]["Enums"]["letter_classification"]
          completed_at?: string | null
          created_at?: string
          destination_unit_id?: string
          first_addressee_id?: string
          id?: string
          letter_date?: string
          letter_number?: string
          received_date?: string
          registrar_id?: string
          sender?: string
          status?: Database["public"]["Enums"]["incoming_letter_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "incoming_letters_destination_unit_id_fkey"
            columns: ["destination_unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incoming_letters_first_addressee_id_fkey"
            columns: ["first_addressee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incoming_letters_registrar_id_fkey"
            columns: ["registrar_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      letter_agenda_sequences: {
        Row: {
          last_value: number
          year: number
        }
        ComputedFields: never
        Insert: {
          last_value: number
          year: number
        }
        Update: {
          last_value?: number
          year?: number
        }
        Relationships: []
      }
      letter_registrars: {
        Row: {
          created_at: string
          created_by: string | null
          profile_id: string
          unit_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          profile_id: string
          unit_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          profile_id?: string
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "letter_registrars_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "letter_registrars_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "letter_registrars_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      milestones: {
        Row: {
          completed_at: string | null
          created_at: string
          created_by: string | null
          due_date: string
          id: string
          project_id: string
          sort_order: number
          status: Database["public"]["Enums"]["milestone_status"]
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          due_date: string
          id?: string
          project_id: string
          sort_order?: number
          status?: Database["public"]["Enums"]["milestone_status"]
          title: string
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          due_date?: string
          id?: string
          project_id?: string
          sort_order?: number
          status?: Database["public"]["Enums"]["milestone_status"]
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "milestones_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "milestones_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          email: boolean
          in_app: boolean
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          email?: boolean
          in_app?: boolean
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        Update: {
          email?: boolean
          in_app?: boolean
          type?: Database["public"]["Enums"]["notification_type"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_preferences_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          actor_id: string | null
          approval_request_id: string | null
          approval_step_id: string | null
          body: string
          comment_id: string | null
          created_at: string
          disposition_id: string | null
          drive_file_id: string | null
          drive_folder_id: string | null
          id: string
          letter_id: string | null
          milestone_id: string | null
          project_id: string | null
          read_at: string | null
          task_id: string | null
          title: string
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          approval_request_id?: string | null
          approval_step_id?: string | null
          body: string
          comment_id?: string | null
          created_at?: string
          disposition_id?: string | null
          drive_file_id?: string | null
          drive_folder_id?: string | null
          id?: string
          letter_id?: string | null
          milestone_id?: string | null
          project_id?: string | null
          read_at?: string | null
          task_id?: string | null
          title: string
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        Update: {
          actor_id?: string | null
          approval_request_id?: string | null
          approval_step_id?: string | null
          body?: string
          comment_id?: string | null
          created_at?: string
          disposition_id?: string | null
          drive_file_id?: string | null
          drive_folder_id?: string | null
          id?: string
          letter_id?: string | null
          milestone_id?: string | null
          project_id?: string | null
          read_at?: string | null
          task_id?: string | null
          title?: string
          type?: Database["public"]["Enums"]["notification_type"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_approval_request_id_fkey"
            columns: ["approval_request_id"]
            isOneToOne: false
            referencedRelation: "approval_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_approval_step_id_fkey"
            columns: ["approval_step_id"]
            isOneToOne: false
            referencedRelation: "approval_request_steps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "task_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_disposition_id_fkey"
            columns: ["disposition_id"]
            isOneToOne: false
            referencedRelation: "dispositions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_drive_file_id_fkey"
            columns: ["drive_file_id"]
            isOneToOne: false
            referencedRelation: "drive_files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_drive_folder_id_fkey"
            columns: ["drive_folder_id"]
            isOneToOne: false
            referencedRelation: "drive_folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_letter_id_fkey"
            columns: ["letter_id"]
            isOneToOne: false
            referencedRelation: "incoming_letters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_milestone_id_fkey"
            columns: ["milestone_id"]
            isOneToOne: false
            referencedRelation: "milestones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      org_memberships: {
        Row: {
          created_at: string
          created_by: string | null
          end_date: string | null
          id: string
          is_primary: boolean
          note: string | null
          position_id: string
          start_date: string
          team_id: string | null
          unit_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          end_date?: string | null
          id?: string
          is_primary?: boolean
          note?: string | null
          position_id: string
          start_date?: string
          team_id?: string | null
          unit_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          end_date?: string | null
          id?: string
          is_primary?: boolean
          note?: string | null
          position_id?: string
          start_date?: string
          team_id?: string | null
          unit_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_memberships_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "org_memberships_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "org_memberships_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "org_memberships_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "org_memberships_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      positions: {
        Row: {
          code: string
          created_at: string
          default_role: Database["public"]["Enums"]["app_role"] | null
          id: string
          is_acting: boolean
          is_active: boolean
          is_leader: boolean
          parent_id: string | null
          scope: Database["public"]["Enums"]["position_scope"]
          sort_order: number
          title: string
          unit_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          default_role?: Database["public"]["Enums"]["app_role"] | null
          id?: string
          is_acting?: boolean
          is_active?: boolean
          is_leader?: boolean
          parent_id?: string | null
          scope?: Database["public"]["Enums"]["position_scope"]
          sort_order?: number
          title: string
          unit_id?: string | null
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          default_role?: Database["public"]["Enums"]["app_role"] | null
          id?: string
          is_acting?: boolean
          is_active?: boolean
          is_leader?: boolean
          parent_id?: string | null
          scope?: Database["public"]["Enums"]["position_scope"]
          sort_order?: number
          title?: string
          unit_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "positions_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "positions_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string
          full_name: string
          id: string
          is_active: boolean
          position_id: string | null
          role: Database["public"]["Enums"]["app_role"]
          role_id: string
          unit_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          full_name: string
          id: string
          is_active?: boolean
          position_id?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          role_id: string
          unit_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          is_active?: boolean
          position_id?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          role_id?: string
          unit_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      project_members: {
        Row: {
          added_by: string | null
          created_at: string
          project_id: string
          role: Database["public"]["Enums"]["project_role"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          created_at?: string
          project_id: string
          role?: Database["public"]["Enums"]["project_role"]
          updated_at?: string
          user_id: string
        }
        Update: {
          added_by?: string | null
          created_at?: string
          project_id?: string
          role?: Database["public"]["Enums"]["project_role"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_members_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_members_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          archived_at: string | null
          code: string
          created_at: string
          created_by: string | null
          description: string | null
          due_date: string
          id: string
          lead_id: string
          name: string
          start_date: string
          status: Database["public"]["Enums"]["project_status"]
          unit_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          code: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string
          id?: string
          lead_id: string
          name: string
          start_date?: string
          status?: Database["public"]["Enums"]["project_status"]
          unit_id: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          code?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string
          id?: string
          lead_id?: string
          name?: string
          start_date?: string
          status?: Database["public"]["Enums"]["project_status"]
          unit_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      roles: {
        Row: {
          base_role: Database["public"]["Enums"]["app_role"]
          created_at: string
          description: string | null
          id: string
          is_system: boolean
          name: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base_role: Database["public"]["Enums"]["app_role"]
          created_at?: string
          description?: string | null
          id?: string
          is_system?: boolean
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          base_role?: Database["public"]["Enums"]["app_role"]
          created_at?: string
          description?: string | null
          id?: string
          is_system?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      task_activity: {
        Row: {
          actor_id: string | null
          created_at: string
          id: number
          new_value: string | null
          old_value: string | null
          task_id: string
          type: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          id?: never
          new_value?: string | null
          old_value?: string | null
          task_id: string
          type: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          id?: never
          new_value?: string | null
          old_value?: string | null
          task_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_activity_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_activity_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_collaborators: {
        Row: {
          added_by: string | null
          created_at: string
          profile_id: string
          task_id: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          created_at?: string
          profile_id: string
          task_id: string
        }
        Update: {
          added_by?: string | null
          created_at?: string
          profile_id?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_collaborators_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_collaborators_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_collaborators_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_comment_attachments: {
        Row: {
          comment_id: string
          created_at: string
          file_name: string
          file_path: string
          id: string
          mime_type: string
          size: number
        }
        ComputedFields: never
        Insert: {
          comment_id: string
          created_at?: string
          file_name: string
          file_path: string
          id?: string
          mime_type: string
          size: number
        }
        Update: {
          comment_id?: string
          created_at?: string
          file_name?: string
          file_path?: string
          id?: string
          mime_type?: string
          size?: number
        }
        Relationships: [
          {
            foreignKeyName: "task_comment_attachments_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "task_comments"
            referencedColumns: ["id"]
          },
        ]
      }
      task_comment_mentions: {
        Row: {
          comment_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          comment_id: string
          user_id: string
        }
        Update: {
          comment_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_comment_mentions_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "task_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_comment_mentions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      task_comments: {
        Row: {
          author_id: string
          body: string
          created_at: string
          edited: boolean
          id: string
          task_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          body: string
          created_at?: string
          edited?: boolean
          id?: string
          task_id: string
          updated_at?: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          edited?: boolean
          id?: string
          task_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_comments_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_documents: {
        Row: {
          document_id: string
          task_id: string
        }
        ComputedFields: never
        Insert: {
          document_id: string
          task_id: string
        }
        Update: {
          document_id?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_documents_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_documents_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_file_links: {
        Row: {
          created_at: string
          file_id: string | null
          file_name: string | null
          id: string
          linked_by: string | null
          share_with_task_viewers: boolean
          task_id: string
          updated_at: string
          version_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_id?: string | null
          file_name?: string | null
          id?: string
          linked_by?: string | null
          share_with_task_viewers?: boolean
          task_id: string
          updated_at?: string
          version_id?: string | null
        }
        Update: {
          created_at?: string
          file_id?: string | null
          file_name?: string | null
          id?: string
          linked_by?: string | null
          share_with_task_viewers?: boolean
          task_id?: string
          updated_at?: string
          version_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "task_file_links_file_id_fkey"
            columns: ["file_id"]
            isOneToOne: false
            referencedRelation: "drive_files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_file_links_linked_by_fkey"
            columns: ["linked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_file_links_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_file_links_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "drive_file_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      task_folder_links: {
        Row: {
          folder_id: string | null
          folder_name_snapshot: string | null
          id: string
          linked_at: string
          linked_by: string | null
          task_id: string
        }
        ComputedFields: never
        Insert: {
          folder_id?: string | null
          folder_name_snapshot?: string | null
          id?: string
          linked_at?: string
          linked_by?: string | null
          task_id: string
        }
        Update: {
          folder_id?: string | null
          folder_name_snapshot?: string | null
          id?: string
          linked_at?: string
          linked_by?: string | null
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_folder_links_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "drive_folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_folder_links_linked_by_fkey"
            columns: ["linked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_folder_links_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_status_history: {
        Row: {
          changed_by: string | null
          created_at: string
          from_status: Database["public"]["Enums"]["task_status"] | null
          id: number
          note: string | null
          task_id: string
          to_status: Database["public"]["Enums"]["task_status"]
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          created_at?: string
          from_status?: Database["public"]["Enums"]["task_status"] | null
          id?: never
          note?: string | null
          task_id: string
          to_status: Database["public"]["Enums"]["task_status"]
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          from_status?: Database["public"]["Enums"]["task_status"] | null
          id?: never
          note?: string | null
          task_id?: string
          to_status?: Database["public"]["Enums"]["task_status"]
        }
        Relationships: [
          {
            foreignKeyName: "task_status_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_status_history_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          assignee_id: string | null
          board_position: number
          completed_at: string | null
          created_at: string
          creator_id: string
          description: string | null
          due_date: string
          id: string
          milestone_id: string | null
          parent_task_id: string | null
          priority: Database["public"]["Enums"]["task_priority"]
          progress: number | null
          project_id: string | null
          start_date: string
          status: Database["public"]["Enums"]["task_status"]
          team_id: string | null
          title: string
          unit_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assignee_id?: string | null
          board_position?: number
          completed_at?: string | null
          created_at?: string
          creator_id: string
          description?: string | null
          due_date?: string
          id?: string
          milestone_id?: string | null
          parent_task_id?: string | null
          priority?: Database["public"]["Enums"]["task_priority"]
          progress?: number | null
          project_id?: string | null
          start_date?: string
          status?: Database["public"]["Enums"]["task_status"]
          team_id?: string | null
          title: string
          unit_id: string
          updated_at?: string
        }
        Update: {
          assignee_id?: string | null
          board_position?: number
          completed_at?: string | null
          created_at?: string
          creator_id?: string
          description?: string | null
          due_date?: string
          id?: string
          milestone_id?: string | null
          parent_task_id?: string | null
          priority?: Database["public"]["Enums"]["task_priority"]
          progress?: number | null
          project_id?: string | null
          start_date?: string
          status?: Database["public"]["Enums"]["task_status"]
          team_id?: string | null
          title?: string
          unit_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_milestone_id_fkey"
            columns: ["milestone_id"]
            isOneToOne: false
            referencedRelation: "milestones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_parent_task_id_fkey"
            columns: ["parent_task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          code: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          short_name: string | null
          sort_order: number
          unit_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          short_name?: string | null
          sort_order?: number
          unit_id: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          short_name?: string | null
          sort_order?: number
          unit_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "teams_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      units: {
        Row: {
          code: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          parent_id: string | null
          short_name: string | null
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          parent_id?: string | null
          short_name?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          parent_id?: string | null
          short_name?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "units_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      active_memberships: {
        Args: { p_user: string }
        Returns: {
          created_at: string
          created_by: string | null
          end_date: string | null
          id: string
          is_primary: boolean
          note: string | null
          position_id: string
          start_date: string
          team_id: string | null
          unit_id: string | null
          updated_at: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "org_memberships"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      approval_direct_manager: { Args: { p_profile: string }; Returns: string }
      approval_object_request_id: { Args: { p_name: string }; Returns: string }
      approval_parent_unit_manager: {
        Args: { p_profile: string }
        Returns: string
      }
      approval_project_lead: {
        Args: { p_subject_id: string; p_subject_type: string }
        Returns: string
      }
      approval_role_label: {
        Args: { p_role: Database["public"]["Enums"]["app_role"] }
        Returns: string
      }
      approval_role_rank: {
        Args: { p_role: Database["public"]["Enums"]["app_role"] }
        Returns: number
      }
      approval_working_days_between: {
        Args: { p_from: string; p_to: string }
        Returns: number
      }
      approve_step: {
        Args: { p_note?: string; p_request_id: string; p_step_order: number }
        Returns: undefined
      }
      archive_letter: { Args: { p_letter: string }; Returns: undefined }
      audit_append: {
        Args: {
          p_action: string
          p_actor_id: string
          p_actor_name: string
          p_actor_unit_id: string
          p_changed_fields: string[]
          p_entity_id: string
          p_entity_type: string
          p_ip_address: unknown
          p_is_sensitive: boolean
          p_new_values: Json
          p_old_values: Json
          p_unit_id: string
          p_user_agent: string
        }
        Returns: number
      }
      audit_redact_keys: { Args: { p_values: Json }; Returns: Json }
      audit_redact_letter_content: { Args: { p_values: Json }; Returns: Json }
      audit_row_hash: {
        Args: {
          p_action: string
          p_actor_id: string
          p_entity_id: string
          p_entity_type: string
          p_new_values: Json
          p_occurred_at: string
          p_old_values: Json
          p_prev_hash: string
        }
        Returns: string
      }
      audit_unit_for: {
        Args: { p_row: Json; p_table: string }
        Returns: string
      }
      can_access_unit: { Args: { target: string }; Returns: boolean }
      can_act_for_recipient: { Args: { p_recipient: string }; Returns: boolean }
      can_assign_to: { Args: { target_profile: string }; Returns: boolean }
      can_create_tasks: { Args: Record<PropertyKey, never>; Returns: boolean }
      can_delete_doc_object: { Args: { p_name: string }; Returns: boolean }
      can_edit_approval_request: {
        Args: { p_request: string }
        Returns: boolean
      }
      can_edit_project_tasks: {
        Args: { target_project: string }
        Returns: boolean
      }
      can_edit_task: { Args: { target_task: string }; Returns: boolean }
      can_manage_doc_folder: {
        Args: { target_folder: string }
        Returns: boolean
      }
      can_manage_doc_unit: { Args: { target_unit: string }; Returns: boolean }
      can_manage_document: {
        Args: { target_document: string }
        Returns: boolean
      }
      can_manage_org: { Args: Record<PropertyKey, never>; Returns: boolean }
      can_manage_project: { Args: { target_project: string }; Returns: boolean }
      can_read_approval_subject: {
        Args: {
          p_subject_id: string
          p_subject_type: string
          p_subject_version_id?: string
        }
        Returns: boolean
      }
      can_upload_approval_object: { Args: { p_name: string }; Returns: boolean }
      can_upload_doc_folder: {
        Args: { target_folder: string }
        Returns: boolean
      }
      can_upload_doc_object: { Args: { p_name: string }; Returns: boolean }
      can_upload_document: {
        Args: { target_document: string }
        Returns: boolean
      }
      can_user_view_document: {
        Args: { target_document: string; target_user: string }
        Returns: boolean
      }
      can_user_view_letter: {
        Args: { p_letter: string; p_user: string }
        Returns: boolean
      }
      can_user_view_project: {
        Args: { target_project: string; target_user: string }
        Returns: boolean
      }
      can_user_view_task: {
        Args: { target_task: string; target_user: string }
        Returns: boolean
      }
      can_view_approval_object: { Args: { p_name: string }; Returns: boolean }
      can_view_approval_request: {
        Args: { p_request: string }
        Returns: boolean
      }
      can_view_audit_entity: {
        Args: { p_entity_id: string; p_entity_type: string }
        Returns: boolean
      }
      can_view_comment: { Args: { target_comment: string }; Returns: boolean }
      can_view_doc_folder: { Args: { target_folder: string }; Returns: boolean }
      can_view_doc_object: { Args: { p_name: string }; Returns: boolean }
      can_view_document: { Args: { target_document: string }; Returns: boolean }
      can_view_letter: { Args: { p_letter: string }; Returns: boolean }
      can_view_letter_secrets: { Args: { p_letter: string }; Returns: boolean }
      can_view_project: { Args: { target_project: string }; Returns: boolean }
      can_view_task: { Args: { target_task: string }; Returns: boolean }
      cancel_request: {
        Args: { p_note?: string; p_request_id: string }
        Returns: undefined
      }
      complete_recipient: {
        Args: { p_note: string; p_recipient: string }
        Returns: undefined
      }
      convert_to_task: { Args: { p_recipient: string }; Returns: string }
      create_approval_notification: {
        Args: {
          p_actor_id: string
          p_body: string
          p_request_id: string
          p_step_id: string
          p_title: string
          p_type: Database["public"]["Enums"]["notification_type"]
          p_user_id: string
        }
        Returns: string
      }
      create_disposition: {
        Args: {
          p_due_date: string
          p_instruction_ids: string[]
          p_letter: string
          p_note: string
          p_parent_recipient: string
          p_recipient_ids: string[]
        }
        Returns: string
      }
      create_disposition_notification: {
        Args: {
          p_actor_id: string
          p_body: string
          p_disposition_id: string
          p_letter_id: string
          p_title: string
          p_type: Database["public"]["Enums"]["notification_type"]
          p_user_id: string
        }
        Returns: string
      }
      create_notification: {
        Args: {
          p_actor_id: string
          p_body: string
          p_comment_id: string
          p_task_id: string
          p_title: string
          p_type: Database["public"]["Enums"]["notification_type"]
          p_user_id: string
        }
        Returns: string
      }
      create_project_notification: {
        Args: {
          p_actor_id: string
          p_body: string
          p_milestone_id: string
          p_project_id: string
          p_title: string
          p_type: Database["public"]["Enums"]["notification_type"]
          p_user_id: string
        }
        Returns: string
      }
      create_task_drive_folder: {
        Args: {
          p_description?: string | null
          p_name: string
          p_parent: string
          p_task: string
        }
        Returns: {
          link_id: string | null
          folder_id: string | null
        }[]
      }
      delete_approval_flow: { Args: { p_flow_id: string }; Returns: undefined }
      doc_object_document_id: { Args: { p_name: string }; Returns: string }
      doc_object_scope: {
        Args: { p_name: string }
        Returns: {
          document_id: string
          unit_id: string
        }[]
      }
      drive_assert_sibling_name: {
        Args: {
          p_file_id?: string
          p_folder_id?: string
          p_name: string
          p_parent_id: string
          p_workspace_id: string
        }
        Returns: undefined
      }
      drive_effective_role: {
        Args: { p_file_id?: string; p_folder_id?: string; p_user: string }
        Returns: Database["public"]["Enums"]["drive_role"]
      }
      drive_effective_roles: {
        Args: { p_file_ids?: string[]; p_folder_ids?: string[] }
        Returns: {
          file_id: string
          folder_id: string
          role: Database["public"]["Enums"]["drive_role"]
        }[]
      }
      drive_ensure_leadership_workspace: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      drive_ensure_root: { Args: { p_workspace: string }; Returns: string }
      drive_ensure_workspace_for_team: {
        Args: { p_team: string }
        Returns: string
      }
      drive_ensure_workspace_for_unit: {
        Args: { p_unit: string }
        Returns: string
      }
      drive_folder_linked_tasks: {
        Args: { p_folder: string }
        Returns: {
          linked_at: string
          task_id: string
          task_status: Database["public"]["Enums"]["task_status"]
          task_title: string
        }[]
      }
      drive_folder_task_link_count: {
        Args: { p_folders: string[] }
        Returns: number
      }
      drive_migration_pick_name: {
        Args: {
          p_desired: string
          p_file: string
          p_folder: string
          p_max: number
          p_parent: string
          p_workspace: string
        }
        Returns: string
      }
      drive_move_file: {
        Args: { p_file: string; p_folder: string }
        Returns: undefined
      }
      drive_move_folder: {
        Args: { p_folder: string; p_parent: string }
        Returns: undefined
      }
      drive_object_file_id: { Args: { p_name: string }; Returns: string }
      drive_object_version_exists: {
        Args: { p_name: string }
        Returns: boolean
      }
      drive_permanently_delete_file: {
        Args: { p_file: string }
        Returns: {
          storage_bucket: string
          storage_path: string
        }[]
      }
      drive_permanently_delete_folder: {
        Args: { p_folder: string }
        Returns: {
          storage_bucket: string
          storage_path: string
        }[]
      }
      drive_purge_expired: {
        Args: Record<PropertyKey, never>
        Returns: {
          storage_bucket: string
          storage_path: string
        }[]
      }
      drive_request_access: {
        Args: { p_file: string; p_task?: string }
        Returns: undefined
      }
      drive_request_folder_access: {
        Args: { p_folder: string; p_task?: string }
        Returns: undefined
      }
      drive_restore_file: {
        Args: { p_file: string; p_folder?: string }
        Returns: undefined
      }
      drive_restore_folder: {
        Args: { p_folder: string; p_parent?: string }
        Returns: undefined
      }
      drive_role_rank: {
        Args: { p_role: Database["public"]["Enums"]["drive_role"] }
        Returns: number
      }
      drive_search_files: {
        Args: {
          p_folder: string
          p_limit?: number
          p_query: string
          p_workspace: string
        }
        Returns: {
          created_at: string
          current_version_id: string | null
          deleted_at: string | null
          deleted_batch_id: string | null
          deleted_by: string | null
          description: string | null
          folder_id: string
          id: string
          name: string
          owner_id: string
          updated_at: string
          workspace_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "drive_files"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      drive_set_inheritance: {
        Args: { p_folder: string; p_restrict: boolean }
        Returns: undefined
      }
      drive_soft_delete_file: {
        Args: { p_batch?: string; p_file: string }
        Returns: string
      }
      drive_soft_delete_folder: {
        Args: { p_batch?: string; p_folder: string }
        Returns: string
      }
      drive_target_workspace: {
        Args: { p_file_id: string; p_folder_id: string }
        Returns: string
      }
      drive_touch_recent: { Args: { p_file: string }; Returns: undefined }
      drive_user_can_view_task: {
        Args: { p_task: string; p_user: string }
        Returns: boolean
      }
      drive_workspace_owner: {
        Args: { p_workspace: string }
        Returns: {
          owner_id: string | null
          owner_name: string | null
          position_title: string | null
          source: string
        }[]
      }
      drive_workspace_owner_ids: {
        Args: { p_workspace: string }
        Returns: {
          owner_id: string | null
          source: string
        }[]
      }
      drive_user_in_unit: {
        Args: { p_unit: string; p_user: string }
        Returns: boolean
      }
      end_org_membership: {
        Args: { p_end_date?: string; p_membership_id: string }
        Returns: undefined
      }
      entity_history: {
        Args: {
          p_entity_id: string
          p_entity_type: string
          p_limit?: number
          p_offset?: number
        }
        Returns: {
          action: string
          actor_name: string
          changed_fields: string[]
          id: number
          new_values: Json
          occurred_at: string
          old_values: Json
        }[]
      }
      generate_approval_reminders: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      generate_disposition_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      generate_due_notifications: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      generate_milestone_due_notifications: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_auditor: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_leader: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_letter_participant: { Args: { p_letter: string }; Returns: boolean }
      is_letter_registrar: { Args: { p_unit: string }; Returns: boolean }
      is_org_leader: { Args: { p_user: string }; Returns: boolean }
      is_project_member: {
        Args: {
          include_viewer?: boolean
          target_project: string
          target_user: string
        }
        Returns: boolean
      }
      is_project_viewer: { Args: { target_project: string }; Returns: boolean }
      is_team_member: {
        Args: { p_team: string; p_user: string }
        Returns: boolean
      }
      leadership_assert_team: {
        Args: {
          p_include_children: boolean
          p_team_id: string
          p_unit_id: string
        }
        Returns: undefined
      }
      leadership_bottlenecks: {
        Args: {
          p_include_children: boolean
          p_period_end: string
          p_period_start: string
          p_team_id?: string
          p_unit_id: string
        }
        Returns: {
          context: string
          is_sensitive: boolean
          item_count: number
          kind: string
          name: string
          oldest_days: number
          ref_id: string
          subject: string
        }[]
      }
      leadership_business_days: {
        Args: { from_date: string; to_date: string }
        Returns: number
      }
      leadership_log_export: {
        Args: {
          p_include_children: boolean
          p_period_end: string
          p_period_start: string
          p_section: string
          p_team_id?: string
          p_unit_id: string
        }
        Returns: number
      }
      leadership_overdue_dispositions: {
        Args: {
          p_include_children: boolean
          p_team_id?: string
          p_unit_id: string
        }
        Returns: {
          agenda_number: string
          classification: Database["public"]["Enums"]["letter_classification"]
          days_overdue: number
          disposition_id: string
          due_date: string
          letter_id: string
          recipient_id: string
          recipient_name: string
          subject: string
        }[]
      }
      leadership_pending_approvals: {
        Args: {
          p_include_children: boolean
          p_team_id?: string
          p_unit_id: string
        }
        Returns: {
          activated_at: string
          approver_id: string
          approver_name: string
          request_id: string
          unit_id: string
          waiting_days: number
        }[]
      }
      leadership_projects_at_risk: {
        Args: {
          p_include_children: boolean
          p_period_end: string
          p_period_start: string
          p_team_id?: string
          p_unit_id: string
        }
        Returns: {
          code: string
          due_date: string
          elapsed_percent: number
          lead_name: string
          name: string
          progress_percent: number
          project_id: string
          reason: string
          remaining_days: number
          unit_id: string
          unit_name: string
        }[]
      }
      leadership_scope_units: {
        Args: { p_include_children: boolean; p_unit_id: string }
        Returns: string[]
      }
      leadership_scope_user_ids: { Args: { p_user: string }; Returns: string[] }
      leadership_summary: {
        Args: {
          p_include_children: boolean
          p_period_end: string
          p_period_start: string
          p_team_id?: string
          p_unit_id: string
        }
        Returns: {
          active_tasks: number
          completed_period: number
          completion_data_since: string
          done_missing_completion: number
          on_time_period: number
          on_time_rate: number
          overdue_dispositions: number
          overdue_tasks: number
          pending_approvals: number
          prev_completed: number
          prev_on_time: number
          prev_on_time_rate: number
          projects_active: number
          projects_at_risk: number
        }[]
      }
      leadership_team_members: {
        Args: { p_team_id: string }
        Returns: string[]
      }
      leadership_today: { Args: Record<PropertyKey, never>; Returns: string }
      leadership_trend: {
        Args: {
          p_include_children: boolean
          p_period_end: string
          p_period_start: string
          p_team_id?: string
          p_unit_id: string
        }
        Returns: {
          bucket_start: string
          completed: number
          on_time: number
        }[]
      }
      leadership_units: {
        Args: {
          p_include_children: boolean
          p_period_end: string
          p_period_start: string
          p_team_id?: string
          p_unit_id: string
        }
        Returns: {
          active_tasks: number
          completed_period: number
          on_time_period: number
          on_time_rate: number
          overdue_dispositions: number
          overdue_tasks: number
          pending_approvals: number
          projects_at_risk: number
          team_id: string
          unit_id: string
          unit_name: string
        }[]
      }
      leadership_workload: {
        Args: {
          p_include_children: boolean
          p_period_end: string
          p_period_start: string
          p_team_id?: string
          p_unit_id: string
        }
        Returns: {
          active_tasks: number
          due_7d: number
          full_name: string
          open_dispositions: number
          overdue_tasks: number
          position_name: string
          profile_id: string
          role: Database["public"]["Enums"]["app_role"]
        }[]
      }
      led_team_ids: { Args: { p_user: string }; Returns: string[] }
      led_unit_ids: { Args: { p_user: string }; Returns: string[] }
      letter_object_letter: { Args: { p_name: string }; Returns: string }
      letter_object_unit: { Args: { p_name: string }; Returns: string }
      log_event: {
        Args: {
          p_action: string
          p_actor_id?: string
          p_actor_name?: string
          p_changed_fields?: string[]
          p_entity_id?: string
          p_entity_type: string
          p_is_sensitive?: boolean
          p_new_values?: Json
          p_old_values?: Json
          p_unit_id?: string
        }
        Returns: number
      }
      mark_read: { Args: { p_recipient: string }; Returns: undefined }
      migrate_documents_to_drive: {
        Args: Record<PropertyKey, never>
        Returns: {
          after_count: number
          before_count: number
          metric: string
        }[]
      }
      my_role: {
        Args: Record<PropertyKey, never>
        Returns: Database["public"]["Enums"]["app_role"]
      }
      my_unit_id: { Args: Record<PropertyKey, never>; Returns: string }
      my_unit_id_of: { Args: { p_profile: string }; Returns: string }
      next_approval_code: { Args: Record<PropertyKey, never>; Returns: string }
      next_letter_agenda: { Args: Record<PropertyKey, never>; Returns: string }
      notification_actor_name: { Args: { p_actor: string }; Returns: string }
      notification_excerpt: { Args: { p_body: string }; Returns: string }
      org_leader_id: { Args: Record<PropertyKey, never>; Returns: string }
      preview_approval_flow: {
        Args: {
          p_flow_id: string
          p_subject_id?: string
          p_subject_type?: string
        }
        Returns: {
          approver_id: string
          approver_name: string
          approver_position: string
          approver_unit_name: string
          step_name: string
          step_order: number
        }[]
      }
      primary_membership: {
        Args: { p_user: string }
        Returns: {
          created_at: string
          created_by: string | null
          end_date: string | null
          id: string
          is_primary: boolean
          note: string | null
          position_id: string
          start_date: string
          team_id: string | null
          unit_id: string | null
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "org_memberships"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      register_letter: {
        Args: {
          p_classification: Database["public"]["Enums"]["letter_classification"]
          p_confirm_duplicate?: boolean
          p_destination_unit_id: string
          p_files: Json
          p_first_addressee_id: string
          p_letter_date: string
          p_letter_id: string
          p_letter_number: string
          p_received_date: string
          p_sender: string
          p_subject: string
          p_summary: string
        }
        Returns: {
          agenda_number: string
          archived_at: string | null
          classification: Database["public"]["Enums"]["letter_classification"]
          completed_at: string | null
          created_at: string
          destination_unit_id: string
          first_addressee_id: string
          id: string
          letter_date: string
          letter_number: string
          received_date: string
          registrar_id: string
          sender: string
          status: Database["public"]["Enums"]["incoming_letter_status"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "incoming_letters"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reject_step: {
        Args: { p_note: string; p_request_id: string; p_step_order: number }
        Returns: undefined
      }
      reopen_disposition: {
        Args: { p_disposition: string; p_note: string }
        Returns: undefined
      }
      resolve_approval_step: {
        Args: {
          p_flow_step_id: string
          p_requester: string
          p_subject_id?: string
          p_subject_type?: string
        }
        Returns: {
          approver_id: string
          approver_name: string
          approver_position: string
          approver_unit_id: string
          approver_unit_name: string
        }[]
      }
      return_step: {
        Args: { p_note: string; p_request_id: string; p_step_order: number }
        Returns: undefined
      }
      save_approval_flow: {
        Args: {
          p_description: string
          p_flow_id: string
          p_name: string
          p_steps: Json
          p_subject_type: string
          p_unit_id?: string
        }
        Returns: {
          duplicated: boolean
          saved_flow_id: string
        }[]
      }
      save_org_membership: {
        Args: {
          p_end_date: string
          p_is_primary: boolean
          p_note: string
          p_position_id: string
          p_replace_current_leader?: boolean
          p_start_date: string
          p_team_id: string
          p_unit_id: string
          p_user_id: string
        }
        Returns: string
      }
      seed_default_approval_flows: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      sees_all: { Args: Record<PropertyKey, never>; Returns: boolean }
      set_approval_flow_active: {
        Args: { p_active: boolean; p_flow_id: string }
        Returns: undefined
      }
      show_limit: { Args: Record<PropertyKey, never>; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      submit_approval: { Args: { p_request_id: string }; Returns: undefined }
      task_folder_link_summary: {
        Args: { p_task: string }
        Returns: {
          breadcrumb: Json | null
          document_count: number | null
          folder_id: string | null
          folder_name: string
          link_id: string
          linked_at: string
          owner_name: string | null
          parent_id: string | null
          role: Database["public"]["Enums"]["drive_role"] | null
          status: string
          subfolder_count: number | null
          updated_at: string | null
          workspace_id: string | null
          workspace_kind: Database["public"]["Enums"]["drive_workspace_kind"] | null
          workspace_name: string | null
        }[]
      }
      task_mention_candidates: {
        Args: { target_task: string }
        Returns: {
          full_name: string
          id: string
          position_title: string
        }[]
      }
      team_leader_id: { Args: { p_team: string }; Returns: string }
      unit_chain: { Args: { target: string }; Returns: string[] }
      unit_descendants: { Args: { target: string }; Returns: string[] }
      unit_leader_id: { Args: { p_unit: string }; Returns: string }
      verify_audit_chain: {
        Args: { p_from_id?: number; p_to_id?: number }
        Returns: {
          checked_count: number
          first_broken_id: number
          is_valid: boolean
        }[]
      }
    }
    Enums: {
      app_role:
        | "kepala_kantor"
        | "wakil_kepala"
        | "kepala_bagian"
        | "kepala_subbagian"
        | "ketua_tim"
        | "staf"
      approval_action_kind:
        | "submitted"
        | "approved"
        | "rejected"
        | "returned"
        | "cancelled"
        | "skipped"
        | "resubmitted"
      approval_approver_type:
        | "direct_manager"
        | "parent_unit_manager"
        | "specific_user"
        | "position_in_unit"
        | "project_lead"
        | "team_leader"
        | "org_leader"
      approval_status:
        | "draft"
        | "pending"
        | "revision"
        | "approved"
        | "rejected"
        | "cancelled"
      approval_step_status:
        | "waiting"
        | "pending"
        | "approved"
        | "rejected"
        | "revision"
        | "skipped"
        | "cancelled"
      disposition_recipient_status:
        | "unread"
        | "read"
        | "forwarded"
        | "in_progress"
        | "done"
      disposition_status: "active" | "done"
      drive_principal_type: "user" | "team" | "unit" | "organization"
      drive_role: "viewer" | "contributor" | "editor" | "owner"
      drive_workspace_kind: "team" | "unit" | "leadership"
      incoming_letter_status:
        | "registered"
        | "in_disposition"
        | "completed"
        | "archived"
      letter_classification: "biasa" | "penting" | "segera" | "rahasia"
      milestone_status: "open" | "done"
      notification_type:
        | "assigned"
        | "mention"
        | "comment"
        | "status_changed"
        | "due_soon"
        | "due_today"
        | "overdue"
        | "document_updated"
        | "project_added"
        | "milestone_due"
        | "approval_requested"
        | "approval_decided"
        | "approval_completed"
        | "approval_reminder"
        | "disposition_received"
        | "disposition_completed"
        | "letter_completed"
        | "disposition_due"
        | "disposition_overdue"
        | "drive_access_granted"
        | "drive_access_requested"
        | "drive_file_permanently_deleted"
      position_scope: "organization" | "unit" | "team"
      project_role: "lead" | "member" | "viewer"
      project_status:
        | "planning"
        | "active"
        | "on_hold"
        | "completed"
        | "cancelled"
      task_priority: "low" | "normal" | "high" | "urgent"
      task_status: "todo" | "in_progress" | "cancelled" | "done"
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
    Enums: {
      app_role: [
        "kepala_kantor",
        "wakil_kepala",
        "kepala_bagian",
        "kepala_subbagian",
        "ketua_tim",
        "staf",
      ],
      approval_action_kind: [
        "submitted",
        "approved",
        "rejected",
        "returned",
        "cancelled",
        "skipped",
        "resubmitted",
      ],
      approval_approver_type: [
        "direct_manager",
        "parent_unit_manager",
        "specific_user",
        "position_in_unit",
        "project_lead",
        "team_leader",
        "org_leader",
      ],
      approval_status: [
        "draft",
        "pending",
        "revision",
        "approved",
        "rejected",
        "cancelled",
      ],
      approval_step_status: [
        "waiting",
        "pending",
        "approved",
        "rejected",
        "revision",
        "skipped",
        "cancelled",
      ],
      disposition_recipient_status: [
        "unread",
        "read",
        "forwarded",
        "in_progress",
        "done",
      ],
      disposition_status: ["active", "done"],
      drive_principal_type: ["user", "team", "unit", "organization"],
      drive_role: ["viewer", "contributor", "editor", "owner"],
      drive_workspace_kind: ["team", "unit", "leadership"],
      incoming_letter_status: [
        "registered",
        "in_disposition",
        "completed",
        "archived",
      ],
      letter_classification: ["biasa", "penting", "segera", "rahasia"],
      milestone_status: ["open", "done"],
      notification_type: [
        "assigned",
        "mention",
        "comment",
        "status_changed",
        "due_soon",
        "due_today",
        "overdue",
        "document_updated",
        "project_added",
        "milestone_due",
        "approval_requested",
        "approval_decided",
        "approval_completed",
        "approval_reminder",
        "disposition_received",
        "disposition_completed",
        "letter_completed",
        "disposition_due",
        "disposition_overdue",
        "drive_access_granted",
        "drive_access_requested",
        "drive_file_permanently_deleted",
      ],
      position_scope: ["organization", "unit", "team"],
      project_role: ["lead", "member", "viewer"],
      project_status: [
        "planning",
        "active",
        "on_hold",
        "completed",
        "cancelled",
      ],
      task_priority: ["low", "normal", "high", "urgent"],
      task_status: ["todo", "in_progress", "cancelled", "done"],
    },
  },
} as const
