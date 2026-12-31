-- Bootstrap for a pristine auth namespace (before 0001); run once in a transaction.
-- Preserve legacy public auth tables. Do not copy users from any other environment.
create schema auth;
create table auth."user" ("id" uuid default gen_random_uuid() not null,
 "name" text not null,
 "email" text not null,
 "emailVerified" boolean not null,
 "image" text,
 "createdAt" timestamp with time zone default CURRENT_TIMESTAMP not null,
 "updatedAt" timestamp with time zone default CURRENT_TIMESTAMP not null,
 constraint "user_email_key" UNIQUE (email),
 constraint "user_pkey" PRIMARY KEY (id));
create table auth."account" ("id" uuid default gen_random_uuid() not null,
 "accountId" text not null,
 "providerId" text not null,
 "userId" uuid not null,
 "accessToken" text,
 "refreshToken" text,
 "idToken" text,
 "accessTokenExpiresAt" timestamp with time zone,
 "refreshTokenExpiresAt" timestamp with time zone,
 "scope" text,
 "password" text,
 "createdAt" timestamp with time zone default CURRENT_TIMESTAMP not null,
 "updatedAt" timestamp with time zone not null,
 constraint "account_pkey" PRIMARY KEY (id),
 constraint "account_userId_fkey" FOREIGN KEY ("userId") REFERENCES auth."user"(id) ON DELETE CASCADE);
create table auth."session" ("id" uuid default gen_random_uuid() not null,
 "expiresAt" timestamp with time zone not null,
 "token" text not null,
 "createdAt" timestamp with time zone default CURRENT_TIMESTAMP not null,
 "updatedAt" timestamp with time zone not null,
 "ipAddress" text,
 "userAgent" text,
 "userId" uuid not null,
 constraint "session_pkey" PRIMARY KEY (id),
 constraint "session_token_key" UNIQUE (token),
 constraint "session_userId_fkey" FOREIGN KEY ("userId") REFERENCES auth."user"(id) ON DELETE CASCADE);
create table auth."verification" ("id" uuid default gen_random_uuid() not null,
 "identifier" text not null,
 "value" text not null,
 "expiresAt" timestamp with time zone not null,
 "createdAt" timestamp with time zone default CURRENT_TIMESTAMP not null,
 "updatedAt" timestamp with time zone default CURRENT_TIMESTAMP not null,
 constraint "verification_pkey" PRIMARY KEY (id));
CREATE INDEX "account_userId_idx" ON auth.account USING btree ("userId");
CREATE INDEX "session_userId_idx" ON auth.session USING btree ("userId");
CREATE INDEX verification_identifier_idx ON auth.verification USING btree (identifier);
