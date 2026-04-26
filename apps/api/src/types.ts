export type DeploymentStatus =
  | "pending"
  | "building"
  | "deploying"
  | "running"
  | "failed";

export type SourceType = "git" | "upload";

export type DeploymentRow = {
  id: string;
  status: DeploymentStatus;
  image_tag: string | null;
  source_type: SourceType;
  source_label: string;
  error: string | null;
  created_at: string;
  updated_at: string;
};
