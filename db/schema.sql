-- Future authenticated repository. Guest v1 uses IndexedDB, not this database.
CREATE TABLE organization (id uuid PRIMARY KEY, name text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE member (id uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES organization(id), auth_subject text NOT NULL, role text NOT NULL CHECK(role IN ('owner','admin','member')), UNIQUE(organization_id,auth_subject));
CREATE TABLE project (id uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES organization(id), name text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(id,organization_id));
CREATE TABLE monitoring_rule (id uuid PRIMARY KEY, project_id uuid NOT NULL, organization_id uuid NOT NULL, configuration jsonb NOT NULL, FOREIGN KEY(project_id,organization_id) REFERENCES project(id,organization_id), UNIQUE(id,organization_id));
CREATE TABLE detection_event (id uuid PRIMARY KEY, organization_id uuid NOT NULL, rule_id uuid NOT NULL, occurred_at timestamptz NOT NULL, metadata jsonb NOT NULL, expires_at timestamptz NOT NULL, FOREIGN KEY(rule_id,organization_id) REFERENCES monitoring_rule(id,organization_id), UNIQUE(id,organization_id));
CREATE TABLE evidence (id uuid PRIMARY KEY, organization_id uuid NOT NULL, event_id uuid NOT NULL, encrypted_object_key text NOT NULL, mime_type text NOT NULL, consent_at timestamptz NOT NULL, expires_at timestamptz NOT NULL, FOREIGN KEY(event_id,organization_id) REFERENCES detection_event(id,organization_id));
CREATE TABLE delivery (id uuid PRIMARY KEY, organization_id uuid NOT NULL, event_id uuid NOT NULL, channel text NOT NULL, status text NOT NULL, attempts int NOT NULL DEFAULT 0, FOREIGN KEY(event_id,organization_id) REFERENCES detection_event(id,organization_id), UNIQUE(event_id,channel));
CREATE INDEX event_tenant_time ON detection_event(organization_id,occurred_at DESC);
-- Enable RLS before connecting a tenant-facing API. No app roles/grants are provided by v1.
ALTER TABLE organization ENABLE ROW LEVEL SECURITY;
ALTER TABLE member ENABLE ROW LEVEL SECURITY;
ALTER TABLE project ENABLE ROW LEVEL SECURITY;
ALTER TABLE monitoring_rule ENABLE ROW LEVEL SECURITY;
ALTER TABLE detection_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery ENABLE ROW LEVEL SECURITY;
