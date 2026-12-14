BEGIN;

CREATE TABLE IF NOT EXISTS rfp_approval_activation_requests (
    ticket_id uuid PRIMARY KEY
        REFERENCES rfp_tickets(ticket_id) ON DELETE RESTRICT,

    response_run_id uuid UNIQUE
        REFERENCES rfp_response_runs(run_id) ON DELETE RESTRICT,

    idempotency_key uuid NOT NULL UNIQUE,

    environment text NOT NULL
        CHECK (environment IN ('qa', 'production')),

    principal_id uuid NOT NULL,
    binding_id uuid NOT NULL,

    authorization_id uuid NOT NULL
        REFERENCES rfp_authorizations(authorization_id),

    authorization_version integer NOT NULL
        CHECK (authorization_version >= 1),

    general_role text NOT NULL
        CHECK (general_role = 'manager'),

    trackflow_user_id text NOT NULL,
    auth_source text NOT NULL,
    issuer text NOT NULL,
    subject text NOT NULL,
    responsible_code text,
    synthetic boolean NOT NULL,

    status text NOT NULL DEFAULT 'authorized'
        CHECK (status IN ('authorized', 'bound')),


    activation_phase text NOT NULL DEFAULT 'pending'
        CHECK (activation_phase IN (
            'pending',
            'checkpoints_pending',
            'activated',
            'blocked'
        )),

    approval_run_id uuid
        REFERENCES rfp_approval_runs(approval_run_id),

    ready_revisions jsonb NOT NULL DEFAULT '[]'::jsonb
        CHECK (jsonb_typeof(ready_revisions) = 'array'),

    activation_detail text,

    authorized_at timestamptz NOT NULL
        DEFAULT clock_timestamp(),

    CONSTRAINT fk_activation_binding
        FOREIGN KEY (binding_id, principal_id, environment)
        REFERENCES rfp_identity_bindings
            (binding_id, principal_id, environment),

    CONSTRAINT ck_activation_response_binding
        CHECK (
            (status = 'authorized' AND response_run_id IS NULL)
            OR
            (status = 'bound' AND response_run_id IS NOT NULL)
        ),

    CONSTRAINT ck_activation_environment
        CHECK (NOT synthetic OR environment = 'qa')
);

COMMIT;
