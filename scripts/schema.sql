--
-- PostgreSQL database dump
--


-- Dumped from database version 17.12
-- Dumped by pg_dump version 18.6 (Ubuntu 18.6-0ubuntu0.26.04.1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS '';


--
-- Name: bet_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.bet_status AS ENUM (
    'pending',
    'won',
    'lost',
    'void',
    'cashed_out'
);


--
-- Name: branch_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.branch_status AS ENUM (
    'active',
    'suspended'
);


--
-- Name: fixture_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.fixture_status AS ENUM (
    'upcoming',
    'live',
    'finished',
    'cancelled'
);


--
-- Name: transaction_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.transaction_type AS ENUM (
    'credit',
    'debit',
    'bet_placed',
    'bet_won',
    'bet_refund',
    'voucher_redeem',
    'bonus_credit',
    'bonus_debit',
    'cash_out',
    'deposit_failed'
);


--
-- Name: user_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.user_role AS ENUM (
    'user',
    'admin',
    'manager',
    'branch_admin',
    'agent',
    'payout',
    'payment_clerk'
);


--
-- Name: withdrawal_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.withdrawal_status AS ENUM (
    'pending',
    'approved',
    'rejected',
    'paid',
    'clerk_review',
    'processing',
    'completed',
    'failed'
);


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: bet_bookings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bet_bookings (
    id integer NOT NULL,
    code text NOT NULL,
    selections jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL
);


--
-- Name: bet_bookings_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.bet_bookings_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: bet_bookings_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.bet_bookings_id_seq OWNED BY public.bet_bookings.id;


--
-- Name: bet_selections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bet_selections (
    id integer NOT NULL,
    bet_id integer NOT NULL,
    fixture_id integer NOT NULL,
    market text NOT NULL,
    selection text NOT NULL,
    odds numeric(10,4) NOT NULL,
    up_won boolean DEFAULT false NOT NULL
);


--
-- Name: bet_selections_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.bet_selections_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: bet_selections_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.bet_selections_id_seq OWNED BY public.bet_selections.id;


--
-- Name: bets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bets (
    id integer NOT NULL,
    code text,
    user_id integer NOT NULL,
    stake numeric(15,2) NOT NULL,
    total_odds numeric(10,4) NOT NULL,
    potential_win numeric(15,2) NOT NULL,
    status public.bet_status DEFAULT 'pending'::public.bet_status NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    agent_id integer,
    branch_id integer,
    qualifying_selections integer DEFAULT 0 NOT NULL,
    bonus_percentage numeric(8,2) DEFAULT '0'::numeric NOT NULL,
    base_win numeric(15,2) DEFAULT '0'::numeric NOT NULL,
    bonus_amount numeric(15,2) DEFAULT '0'::numeric NOT NULL,
    max_win_applied boolean DEFAULT false NOT NULL,
    cash_out_amount numeric(15,2),
    cash_out_at timestamp with time zone,
    cash_out_margin_used numeric(8,2),
    cash_out_fair_value numeric(15,2),
    cash_out_probability numeric(8,4),
    cash_out_odds_snapshot jsonb,
    cash_out_ip text,
    cash_out_device text,
    exchange_rate numeric(10,4),
    cash_out_exchange_rate numeric(10,4)
);


--
-- Name: bets_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.bets_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: bets_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.bets_id_seq OWNED BY public.bets.id;


--
-- Name: branch_float_allocations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.branch_float_allocations (
    id integer NOT NULL,
    branch_id integer NOT NULL,
    agent_id integer NOT NULL,
    allocated_by integer NOT NULL,
    wallet_id integer,
    currency character varying(3) DEFAULT 'USD'::character varying NOT NULL,
    amount numeric(15,2) NOT NULL,
    shift_date date NOT NULL,
    shift_label text DEFAULT 'Day'::text NOT NULL,
    status text DEFAULT 'open'::text NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: branch_float_allocations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.branch_float_allocations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: branch_float_allocations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.branch_float_allocations_id_seq OWNED BY public.branch_float_allocations.id;


--
-- Name: branches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.branches (
    id integer NOT NULL,
    name text NOT NULL,
    code text NOT NULL,
    country text NOT NULL,
    city text NOT NULL,
    address text NOT NULL,
    phone text NOT NULL,
    email text NOT NULL,
    status public.branch_status DEFAULT 'active'::public.branch_status NOT NULL,
    balance numeric(15,2) DEFAULT '0'::numeric NOT NULL,
    balance_cdf numeric(15,2) DEFAULT '0'::numeric NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: branches_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.branches_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: branches_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.branches_id_seq OWNED BY public.branches.id;


--
-- Name: cash_out_audit_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cash_out_audit_log (
    id integer NOT NULL,
    bet_id integer NOT NULL,
    user_id integer NOT NULL,
    username text,
    stake numeric(15,2) NOT NULL,
    potential_win numeric(15,2) NOT NULL,
    offer_amount numeric(15,2) NOT NULL,
    accepted_amount numeric(15,2),
    margin_used numeric(8,2) NOT NULL,
    remaining_selections jsonb NOT NULL,
    live_odds jsonb NOT NULL,
    admin_settings_version text,
    ip_address text,
    browser text,
    device text,
    status text DEFAULT 'offered'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: cash_out_audit_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.cash_out_audit_log_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: cash_out_audit_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.cash_out_audit_log_id_seq OWNED BY public.cash_out_audit_log.id;


--
-- Name: cash_up_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cash_up_sessions (
    id integer NOT NULL,
    allocation_id integer NOT NULL,
    branch_id integer NOT NULL,
    agent_id integer NOT NULL,
    performed_by integer NOT NULL,
    currency character varying(3) DEFAULT 'USD'::character varying NOT NULL,
    opening_float numeric(15,2) NOT NULL,
    total_bets numeric(15,2) DEFAULT '0'::numeric NOT NULL,
    total_payouts numeric(15,2) DEFAULT '0'::numeric NOT NULL,
    expected_return numeric(15,2) NOT NULL,
    cash_returned numeric(15,2) NOT NULL,
    variance numeric(15,2) NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: cash_up_sessions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.cash_up_sessions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: cash_up_sessions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.cash_up_sessions_id_seq OWNED BY public.cash_up_sessions.id;


--
-- Name: fixtures; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fixtures (
    id integer NOT NULL,
    league_id integer NOT NULL,
    home_team_id integer NOT NULL,
    away_team_id integer NOT NULL,
    start_time timestamp with time zone NOT NULL,
    status public.fixture_status DEFAULT 'upcoming'::public.fixture_status NOT NULL,
    score_home integer,
    score_away integer,
    external_id text
);


--
-- Name: fixtures_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.fixtures_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fixtures_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.fixtures_id_seq OWNED BY public.fixtures.id;


--
-- Name: kelpay_deposits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.kelpay_deposits (
    id integer NOT NULL,
    deposit_id text NOT NULL,
    user_id integer NOT NULL,
    wallet_id integer NOT NULL,
    amount numeric(15,2) NOT NULL,
    currency character varying(3) NOT NULL,
    phone_number text NOT NULL,
    operator text,
    status text DEFAULT 'PENDING'::text NOT NULL,
    kelpay_status text,
    kelpay_response jsonb,
    wallet_credited boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    kelpay_transaction_id text,
    status_check_count integer DEFAULT 0 NOT NULL
);


--
-- Name: leagues; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.leagues (
    id integer NOT NULL,
    sport_id integer NOT NULL,
    name text NOT NULL,
    external_id text,
    country_name text,
    country_key text,
    country_logo text,
    league_logo text,
    sort_order integer DEFAULT 999 NOT NULL
);


--
-- Name: leagues_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.leagues_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: leagues_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.leagues_id_seq OWNED BY public.leagues.id;


--
-- Name: lottery_draws; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.lottery_draws (
    id integer NOT NULL,
    game_id integer NOT NULL,
    draw_date timestamp with time zone NOT NULL,
    winning_numbers jsonb DEFAULT '[]'::jsonb NOT NULL,
    bonus_numbers jsonb DEFAULT '[]'::jsonb NOT NULL,
    jackpot numeric(20,2) DEFAULT 0 NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: lottery_draws_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.lottery_draws_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: lottery_draws_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.lottery_draws_id_seq OWNED BY public.lottery_draws.id;


--
-- Name: lottery_games; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.lottery_games (
    id integer NOT NULL,
    name text NOT NULL,
    slug text NOT NULL,
    country text NOT NULL,
    main_numbers_count integer NOT NULL,
    main_numbers_max integer NOT NULL,
    bonus_numbers_count integer DEFAULT 0 NOT NULL,
    bonus_numbers_max integer DEFAULT 0 NOT NULL,
    ticket_price numeric(10,2) NOT NULL,
    jackpot numeric(20,2) DEFAULT 0 NOT NULL,
    next_draw_at timestamp with time zone,
    is_active boolean DEFAULT true NOT NULL,
    color text DEFAULT '#4ade80'::text NOT NULL,
    emoji text DEFAULT 'ðŸŽ°'::text NOT NULL,
    description text,
    payout_config jsonb DEFAULT '{"bonusOnly": "45/1", "withBonus": {"1": "344/1", "2": "2805/1", "3": "27645/1", "4": "460045/1"}, "excludedBonus": {"1": "13/2", "2": "60/1", "3": "600/1", "4": "10000/1", "5": "100000/1"}, "includedBonus": {"1": "11/2", "2": "50/1", "3": "420/1", "4": "5000/1", "5": "50000/1"}}'::jsonb,
    min_stake numeric(10,2) DEFAULT 1.00 NOT NULL,
    max_stake numeric(10,2) DEFAULT 100.00 NOT NULL,
    max_payout numeric(20,2) DEFAULT 500000.00 NOT NULL,
    enabled_play_types jsonb DEFAULT '["1", "2", "3", "4", "5", "6", "bonus_only"]'::jsonb NOT NULL,
    website text,
    scraper_class text,
    draw_days jsonb DEFAULT '[]'::jsonb,
    draw_time text,
    timezone text DEFAULT 'UTC'::text,
    logo_url text,
    betting_cutoff_minutes integer DEFAULT 15 NOT NULL
);


--
-- Name: lottery_games_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.lottery_games_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: lottery_games_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.lottery_games_id_seq OWNED BY public.lottery_games.id;


--
-- Name: lottery_tickets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.lottery_tickets (
    id integer NOT NULL,
    user_id integer NOT NULL,
    wallet_id integer,
    currency character varying(3) DEFAULT 'USD'::character varying NOT NULL,
    game_id integer NOT NULL,
    draw_id integer,
    numbers jsonb NOT NULL,
    bonus_numbers jsonb DEFAULT '[]'::jsonb NOT NULL,
    stake numeric(10,2) NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    prize_amount numeric(20,2),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    bonus_mode text,
    play_type text,
    odds text,
    potential_win numeric(20,2),
    code text
);


--
-- Name: lottery_tickets_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.lottery_tickets_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: lottery_tickets_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.lottery_tickets_id_seq OWNED BY public.lottery_tickets.id;


--
-- Name: markets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.markets (
    id integer NOT NULL,
    fixture_id integer NOT NULL,
    market_type text NOT NULL,
    suspended boolean DEFAULT false NOT NULL
);


--
-- Name: markets_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.markets_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: markets_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.markets_id_seq OWNED BY public.markets.id;


--
-- Name: notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notifications (
    id integer NOT NULL,
    user_id integer NOT NULL,
    type text NOT NULL,
    title text NOT NULL,
    message text NOT NULL,
    read boolean DEFAULT false NOT NULL,
    data jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: notifications_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.notifications_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: notifications_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.notifications_id_seq OWNED BY public.notifications.id;


--
-- Name: odds; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.odds (
    id integer NOT NULL,
    market_id integer NOT NULL,
    selection text NOT NULL,
    odds_value text NOT NULL
);


--
-- Name: odds_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.odds_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: odds_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.odds_id_seq OWNED BY public.odds.id;


--
-- Name: password_reset_otps; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.password_reset_otps (
    id integer NOT NULL,
    user_id integer NOT NULL,
    otp_hash text NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    used_at timestamp with time zone
);


--
-- Name: password_reset_otps_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.password_reset_otps_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: password_reset_otps_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.password_reset_otps_id_seq OWNED BY public.password_reset_otps.id;


--
-- Name: kelpay_deposits_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.kelpay_deposits_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: kelpay_deposits_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.kelpay_deposits_id_seq OWNED BY public.kelpay_deposits.id;


--
-- Name: referral_rewards; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.referral_rewards (
    id integer NOT NULL,
    referrer_id integer NOT NULL,
    referred_user_id integer NOT NULL,
    deposit_number integer NOT NULL,
    deposit_amount numeric(15,2) NOT NULL,
    reward_amount numeric(15,2) NOT NULL,
    status text DEFAULT 'credited'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: referral_rewards_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.referral_rewards_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: referral_rewards_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.referral_rewards_id_seq OWNED BY public.referral_rewards.id;


--
-- Name: scraper_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.scraper_logs (
    id integer NOT NULL,
    game_id integer,
    website text,
    status text NOT NULL,
    message text,
    execution_time integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: scraper_logs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.scraper_logs_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: scraper_logs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.scraper_logs_id_seq OWNED BY public.scraper_logs.id;


--
-- Name: settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.settings (
    key text NOT NULL,
    value text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: settlement_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.settlement_logs (
    id integer NOT NULL,
    draw_id integer,
    game_id integer,
    tickets_checked integer DEFAULT 0 NOT NULL,
    winning_tickets integer DEFAULT 0 NOT NULL,
    total_paid numeric(20,2) DEFAULT 0 NOT NULL,
    execution_time integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: settlement_logs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.settlement_logs_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: settlement_logs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.settlement_logs_id_seq OWNED BY public.settlement_logs.id;


--
-- Name: slides; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.slides (
    id integer NOT NULL,
    filename text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: slides_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.slides_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: slides_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.slides_id_seq OWNED BY public.slides.id;


--
-- Name: sports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sports (
    id integer NOT NULL,
    name text NOT NULL,
    icon text
);


--
-- Name: sports_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.sports_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: sports_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.sports_id_seq OWNED BY public.sports.id;


--
-- Name: teams; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.teams (
    id integer NOT NULL,
    name text NOT NULL,
    logo text,
    external_id text
);


--
-- Name: teams_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.teams_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: teams_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.teams_id_seq OWNED BY public.teams.id;


--
-- Name: transactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.transactions (
    id integer NOT NULL,
    wallet_id integer NOT NULL,
    amount numeric(15,2) NOT NULL,
    type public.transaction_type NOT NULL,
    description text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: transactions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.transactions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: transactions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.transactions_id_seq OWNED BY public.transactions.id;


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id integer NOT NULL,
    username text NOT NULL,
    email text NOT NULL,
    password_hash text NOT NULL,
    role public.user_role DEFAULT 'user'::public.user_role NOT NULL,
    public_id integer,
    first_name text,
    last_name text,
    phone_number text,
    mobile_operator text,
    secondary_phone_number text,
    secondary_mobile_operator text,
    disabled boolean DEFAULT false NOT NULL,
    disabled_reason text,
    login_attempts integer DEFAULT 0 NOT NULL,
    must_change_password boolean DEFAULT false NOT NULL,
    temp_password_hash text,
    temp_password_expiry timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    branch_id integer,
    commission_rate numeric(5,2) DEFAULT 0.00,
    referral_code text,
    referred_by integer,
    deposit_limit_daily numeric(15,2),
    deposit_limit_weekly numeric(15,2),
    deposit_limit_monthly numeric(15,2),
    loss_limit_daily numeric(15,2),
    loss_limit_weekly numeric(15,2),
    loss_limit_monthly numeric(15,2),
    stake_limit_daily numeric(15,2),
    stake_limit_weekly numeric(15,2),
    stake_limit_monthly numeric(15,2),
    self_excluded_until timestamp with time zone,
    cool_off_until timestamp with time zone,
    terms_accepted_at timestamp with time zone,
    age_verified boolean DEFAULT false NOT NULL,
    rg_updated_at timestamp with time zone
);


--
-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.users_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: users_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.users_id_seq OWNED BY public.users.id;


--
-- Name: vouchers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.vouchers (
    id integer NOT NULL,
    code text NOT NULL,
    value numeric(10,2) NOT NULL,
    is_redeemed boolean DEFAULT false NOT NULL,
    redeemed_by integer,
    redeemed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    branch_id integer,
    allocated_to_branch boolean DEFAULT false NOT NULL,
    allocated_to_branch_at timestamp with time zone,
    agent_id integer,
    sold_at timestamp with time zone,
    printed_at timestamp with time zone
);


--
-- Name: vouchers_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.vouchers_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: vouchers_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.vouchers_id_seq OWNED BY public.vouchers.id;


--
-- Name: wallets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.wallets (
    id integer NOT NULL,
    user_id integer NOT NULL,
    balance numeric(15,2) DEFAULT 0.00 NOT NULL,
    currency character varying(3) DEFAULT 'USD'::character varying NOT NULL,
    bonus_balance numeric(15,2) DEFAULT 0.00 NOT NULL,
    bonus_rollover_remaining numeric(15,2) DEFAULT 0.00 NOT NULL
);


--
-- Name: wallets_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.wallets_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: wallets_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.wallets_id_seq OWNED BY public.wallets.id;


--
-- Name: webhook_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.webhook_logs (
    id integer NOT NULL,
    event_type text NOT NULL,
    payload jsonb NOT NULL,
    processed boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: webhook_logs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.webhook_logs_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: webhook_logs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.webhook_logs_id_seq OWNED BY public.webhook_logs.id;


--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_logs (
    id integer NOT NULL,
    actor_id integer,
    actor_role text,
    action text NOT NULL,
    entity_type text NOT NULL,
    entity_id text,
    details jsonb,
    ip text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: audit_logs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.audit_logs_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: audit_logs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.audit_logs_id_seq OWNED BY public.audit_logs.id;


--
-- Name: withdrawals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.withdrawals (
    id integer NOT NULL,
    user_id integer NOT NULL,
    amount numeric(15,2) NOT NULL,
    bank_details text NOT NULL,
    status public.withdrawal_status DEFAULT 'pending'::public.withdrawal_status NOT NULL,
    admin_note text,
    bet_id integer,
    branch_id integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    currency character varying(3) DEFAULT 'USD'::character varying NOT NULL,
    phone_number text,
    operator text,
    kelpay_payout_id text,
    kelpay_status text,
    kelpay_response jsonb,
    clerk_id integer,
    clerk_note text,
    clerk_actioned_at timestamp with time zone,
    lottery_ticket_id integer,
    kelpay_transaction_id text,
    status_check_count integer DEFAULT 0 NOT NULL
);


--
-- Name: withdrawals_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.withdrawals_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: withdrawals_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.withdrawals_id_seq OWNED BY public.withdrawals.id;


--
-- Name: bet_bookings id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bet_bookings ALTER COLUMN id SET DEFAULT nextval('public.bet_bookings_id_seq'::regclass);


--
-- Name: bet_selections id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bet_selections ALTER COLUMN id SET DEFAULT nextval('public.bet_selections_id_seq'::regclass);


--
-- Name: bets id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bets ALTER COLUMN id SET DEFAULT nextval('public.bets_id_seq'::regclass);


--
-- Name: branch_float_allocations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_float_allocations ALTER COLUMN id SET DEFAULT nextval('public.branch_float_allocations_id_seq'::regclass);


--
-- Name: branches id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branches ALTER COLUMN id SET DEFAULT nextval('public.branches_id_seq'::regclass);


--
-- Name: cash_out_audit_log id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_out_audit_log ALTER COLUMN id SET DEFAULT nextval('public.cash_out_audit_log_id_seq'::regclass);


--
-- Name: cash_up_sessions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_up_sessions ALTER COLUMN id SET DEFAULT nextval('public.cash_up_sessions_id_seq'::regclass);


--
-- Name: fixtures id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fixtures ALTER COLUMN id SET DEFAULT nextval('public.fixtures_id_seq'::regclass);


--
-- Name: kelpay_deposits id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kelpay_deposits ALTER COLUMN id SET DEFAULT nextval('public.kelpay_deposits_id_seq'::regclass);


--
-- Name: leagues id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leagues ALTER COLUMN id SET DEFAULT nextval('public.leagues_id_seq'::regclass);


--
-- Name: lottery_draws id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lottery_draws ALTER COLUMN id SET DEFAULT nextval('public.lottery_draws_id_seq'::regclass);


--
-- Name: lottery_games id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lottery_games ALTER COLUMN id SET DEFAULT nextval('public.lottery_games_id_seq'::regclass);


--
-- Name: lottery_tickets id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lottery_tickets ALTER COLUMN id SET DEFAULT nextval('public.lottery_tickets_id_seq'::regclass);


--
-- Name: markets id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.markets ALTER COLUMN id SET DEFAULT nextval('public.markets_id_seq'::regclass);


--
-- Name: notifications id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications ALTER COLUMN id SET DEFAULT nextval('public.notifications_id_seq'::regclass);


--
-- Name: odds id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.odds ALTER COLUMN id SET DEFAULT nextval('public.odds_id_seq'::regclass);


--
-- Name: password_reset_otps id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_reset_otps ALTER COLUMN id SET DEFAULT nextval('public.password_reset_otps_id_seq'::regclass);


--
-- Name: referral_rewards id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.referral_rewards ALTER COLUMN id SET DEFAULT nextval('public.referral_rewards_id_seq'::regclass);


--
-- Name: scraper_logs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scraper_logs ALTER COLUMN id SET DEFAULT nextval('public.scraper_logs_id_seq'::regclass);


--
-- Name: settlement_logs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.settlement_logs ALTER COLUMN id SET DEFAULT nextval('public.settlement_logs_id_seq'::regclass);


--
-- Name: slides id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.slides ALTER COLUMN id SET DEFAULT nextval('public.slides_id_seq'::regclass);


--
-- Name: sports id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sports ALTER COLUMN id SET DEFAULT nextval('public.sports_id_seq'::regclass);


--
-- Name: teams id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teams ALTER COLUMN id SET DEFAULT nextval('public.teams_id_seq'::regclass);


--
-- Name: transactions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transactions ALTER COLUMN id SET DEFAULT nextval('public.transactions_id_seq'::regclass);


--
-- Name: users id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users ALTER COLUMN id SET DEFAULT nextval('public.users_id_seq'::regclass);


--
-- Name: vouchers id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vouchers ALTER COLUMN id SET DEFAULT nextval('public.vouchers_id_seq'::regclass);


--
-- Name: wallets id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallets ALTER COLUMN id SET DEFAULT nextval('public.wallets_id_seq'::regclass);


--
-- Name: webhook_logs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.webhook_logs ALTER COLUMN id SET DEFAULT nextval('public.webhook_logs_id_seq'::regclass);


--
-- Name: audit_logs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs ALTER COLUMN id SET DEFAULT nextval('public.audit_logs_id_seq'::regclass);


--
-- Name: withdrawals id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.withdrawals ALTER COLUMN id SET DEFAULT nextval('public.withdrawals_id_seq'::regclass);


--
-- Name: bet_bookings bet_bookings_code_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bet_bookings
    ADD CONSTRAINT bet_bookings_code_unique UNIQUE (code);


--
-- Name: bet_bookings bet_bookings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bet_bookings
    ADD CONSTRAINT bet_bookings_pkey PRIMARY KEY (id);


--
-- Name: bet_selections bet_selections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bet_selections
    ADD CONSTRAINT bet_selections_pkey PRIMARY KEY (id);


--
-- Name: bets bets_code_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bets
    ADD CONSTRAINT bets_code_unique UNIQUE (code);


--
-- Name: bets bets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bets
    ADD CONSTRAINT bets_pkey PRIMARY KEY (id);


--
-- Name: branch_float_allocations branch_float_allocations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_float_allocations
    ADD CONSTRAINT branch_float_allocations_pkey PRIMARY KEY (id);


--
-- Name: branches branches_code_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branches
    ADD CONSTRAINT branches_code_unique UNIQUE (code);


--
-- Name: branches branches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branches
    ADD CONSTRAINT branches_pkey PRIMARY KEY (id);


--
-- Name: cash_out_audit_log cash_out_audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_out_audit_log
    ADD CONSTRAINT cash_out_audit_log_pkey PRIMARY KEY (id);


--
-- Name: cash_up_sessions cash_up_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_up_sessions
    ADD CONSTRAINT cash_up_sessions_pkey PRIMARY KEY (id);


--
-- Name: fixtures fixtures_external_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fixtures
    ADD CONSTRAINT fixtures_external_id_unique UNIQUE (external_id);


--
-- Name: fixtures fixtures_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fixtures
    ADD CONSTRAINT fixtures_pkey PRIMARY KEY (id);


--
-- Name: leagues leagues_external_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leagues
    ADD CONSTRAINT leagues_external_id_unique UNIQUE (external_id);


--
-- Name: leagues leagues_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leagues
    ADD CONSTRAINT leagues_pkey PRIMARY KEY (id);


--
-- Name: lottery_draws lottery_draws_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lottery_draws
    ADD CONSTRAINT lottery_draws_pkey PRIMARY KEY (id);


--
-- Name: lottery_games lottery_games_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lottery_games
    ADD CONSTRAINT lottery_games_pkey PRIMARY KEY (id);


--
-- Name: lottery_games lottery_games_slug_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lottery_games
    ADD CONSTRAINT lottery_games_slug_unique UNIQUE (slug);


--
-- Name: lottery_tickets lottery_tickets_code_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lottery_tickets
    ADD CONSTRAINT lottery_tickets_code_unique UNIQUE (code);


--
-- Name: lottery_tickets lottery_tickets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lottery_tickets
    ADD CONSTRAINT lottery_tickets_pkey PRIMARY KEY (id);


--
-- Name: markets markets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.markets
    ADD CONSTRAINT markets_pkey PRIMARY KEY (id);


--
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);


--
-- Name: odds odds_market_selection_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.odds
    ADD CONSTRAINT odds_market_selection_unique UNIQUE (market_id, selection);


--
-- Name: odds odds_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.odds
    ADD CONSTRAINT odds_pkey PRIMARY KEY (id);


--
-- Name: password_reset_otps password_reset_otps_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_reset_otps
    ADD CONSTRAINT password_reset_otps_pkey PRIMARY KEY (id);


--
-- Name: kelpay_deposits kelpay_deposits_deposit_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kelpay_deposits
    ADD CONSTRAINT kelpay_deposits_deposit_id_unique UNIQUE (deposit_id);


--
-- Name: kelpay_deposits kelpay_deposits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kelpay_deposits
    ADD CONSTRAINT kelpay_deposits_pkey PRIMARY KEY (id);


--
-- Name: referral_rewards referral_rewards_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.referral_rewards
    ADD CONSTRAINT referral_rewards_pkey PRIMARY KEY (id);


--
-- Name: scraper_logs scraper_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scraper_logs
    ADD CONSTRAINT scraper_logs_pkey PRIMARY KEY (id);


--
-- Name: settings settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.settings
    ADD CONSTRAINT settings_pkey PRIMARY KEY (key);


--
-- Name: settlement_logs settlement_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.settlement_logs
    ADD CONSTRAINT settlement_logs_pkey PRIMARY KEY (id);


--
-- Name: slides slides_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.slides
    ADD CONSTRAINT slides_pkey PRIMARY KEY (id);


--
-- Name: sports sports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sports
    ADD CONSTRAINT sports_pkey PRIMARY KEY (id);


--
-- Name: teams teams_external_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teams
    ADD CONSTRAINT teams_external_id_unique UNIQUE (external_id);


--
-- Name: teams teams_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teams
    ADD CONSTRAINT teams_pkey PRIMARY KEY (id);


--
-- Name: transactions transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transactions
    ADD CONSTRAINT transactions_pkey PRIMARY KEY (id);


--
-- Name: users users_email_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_unique UNIQUE (email);


--
-- Name: users users_phone_number_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_phone_number_unique UNIQUE (phone_number);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: users users_public_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_public_id_unique UNIQUE (public_id);


--
-- Name: users users_referral_code_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_referral_code_unique UNIQUE (referral_code);


--
-- Name: users users_username_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_username_unique UNIQUE (username);


--
-- Name: vouchers vouchers_code_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vouchers
    ADD CONSTRAINT vouchers_code_unique UNIQUE (code);


--
-- Name: vouchers vouchers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vouchers
    ADD CONSTRAINT vouchers_pkey PRIMARY KEY (id);


--
-- Name: wallets wallets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallets
    ADD CONSTRAINT wallets_pkey PRIMARY KEY (id);


--
-- Name: webhook_logs webhook_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.webhook_logs
    ADD CONSTRAINT webhook_logs_pkey PRIMARY KEY (id);


--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);


--
-- Name: withdrawals withdrawals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.withdrawals
    ADD CONSTRAINT withdrawals_pkey PRIMARY KEY (id);


--
-- Name: idx_fixtures_league_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fixtures_league_id ON public.fixtures USING btree (league_id);


--
-- Name: idx_fixtures_start_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fixtures_start_time ON public.fixtures USING btree (start_time);


--
-- Name: idx_fixtures_status_start_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fixtures_status_start_time ON public.fixtures USING btree (status, start_time);


--
-- Name: idx_markets_fixture_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_markets_fixture_id ON public.markets USING btree (fixture_id);


--
-- Name: idx_odds_market_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_odds_market_id ON public.odds USING btree (market_id);


--
-- Name: bet_selections bet_selections_bet_id_bets_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bet_selections
    ADD CONSTRAINT bet_selections_bet_id_bets_id_fk FOREIGN KEY (bet_id) REFERENCES public.bets(id) ON DELETE CASCADE;


--
-- Name: bet_selections bet_selections_fixture_id_fixtures_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bet_selections
    ADD CONSTRAINT bet_selections_fixture_id_fixtures_id_fk FOREIGN KEY (fixture_id) REFERENCES public.fixtures(id);


--
-- Name: bets bets_agent_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bets
    ADD CONSTRAINT bets_agent_id_users_id_fk FOREIGN KEY (agent_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: bets bets_user_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bets
    ADD CONSTRAINT bets_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: branch_float_allocations branch_float_allocations_agent_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_float_allocations
    ADD CONSTRAINT branch_float_allocations_agent_id_users_id_fk FOREIGN KEY (agent_id) REFERENCES public.users(id);


--
-- Name: branch_float_allocations branch_float_allocations_allocated_by_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_float_allocations
    ADD CONSTRAINT branch_float_allocations_allocated_by_users_id_fk FOREIGN KEY (allocated_by) REFERENCES public.users(id);


--
-- Name: branch_float_allocations branch_float_allocations_branch_id_branches_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_float_allocations
    ADD CONSTRAINT branch_float_allocations_branch_id_branches_id_fk FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: branch_float_allocations branch_float_allocations_wallet_id_wallets_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_float_allocations
    ADD CONSTRAINT branch_float_allocations_wallet_id_wallets_id_fk FOREIGN KEY (wallet_id) REFERENCES public.wallets(id) ON DELETE SET NULL;


--
-- Name: cash_out_audit_log cash_out_audit_log_bet_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_out_audit_log
    ADD CONSTRAINT cash_out_audit_log_bet_id_fkey FOREIGN KEY (bet_id) REFERENCES public.bets(id) ON DELETE CASCADE;


--
-- Name: cash_out_audit_log cash_out_audit_log_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_out_audit_log
    ADD CONSTRAINT cash_out_audit_log_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: cash_up_sessions cash_up_sessions_agent_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_up_sessions
    ADD CONSTRAINT cash_up_sessions_agent_id_users_id_fk FOREIGN KEY (agent_id) REFERENCES public.users(id);


--
-- Name: cash_up_sessions cash_up_sessions_allocation_id_branch_float_allocations_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_up_sessions
    ADD CONSTRAINT cash_up_sessions_allocation_id_branch_float_allocations_id_fk FOREIGN KEY (allocation_id) REFERENCES public.branch_float_allocations(id);


--
-- Name: cash_up_sessions cash_up_sessions_branch_id_branches_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_up_sessions
    ADD CONSTRAINT cash_up_sessions_branch_id_branches_id_fk FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: cash_up_sessions cash_up_sessions_performed_by_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_up_sessions
    ADD CONSTRAINT cash_up_sessions_performed_by_users_id_fk FOREIGN KEY (performed_by) REFERENCES public.users(id);


--
-- Name: fixtures fixtures_away_team_id_teams_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fixtures
    ADD CONSTRAINT fixtures_away_team_id_teams_id_fk FOREIGN KEY (away_team_id) REFERENCES public.teams(id);


--
-- Name: fixtures fixtures_home_team_id_teams_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fixtures
    ADD CONSTRAINT fixtures_home_team_id_teams_id_fk FOREIGN KEY (home_team_id) REFERENCES public.teams(id);


--
-- Name: fixtures fixtures_league_id_leagues_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fixtures
    ADD CONSTRAINT fixtures_league_id_leagues_id_fk FOREIGN KEY (league_id) REFERENCES public.leagues(id) ON DELETE CASCADE;


--
-- Name: leagues leagues_sport_id_sports_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leagues
    ADD CONSTRAINT leagues_sport_id_sports_id_fk FOREIGN KEY (sport_id) REFERENCES public.sports(id) ON DELETE CASCADE;


--
-- Name: lottery_draws lottery_draws_game_id_lottery_games_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lottery_draws
    ADD CONSTRAINT lottery_draws_game_id_lottery_games_id_fk FOREIGN KEY (game_id) REFERENCES public.lottery_games(id) ON DELETE CASCADE;


--
-- Name: lottery_tickets lottery_tickets_draw_id_lottery_draws_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lottery_tickets
    ADD CONSTRAINT lottery_tickets_draw_id_lottery_draws_id_fk FOREIGN KEY (draw_id) REFERENCES public.lottery_draws(id) ON DELETE SET NULL;


--
-- Name: lottery_tickets lottery_tickets_game_id_lottery_games_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lottery_tickets
    ADD CONSTRAINT lottery_tickets_game_id_lottery_games_id_fk FOREIGN KEY (game_id) REFERENCES public.lottery_games(id);


--
-- Name: lottery_tickets lottery_tickets_user_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lottery_tickets
    ADD CONSTRAINT lottery_tickets_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: lottery_tickets lottery_tickets_wallet_id_wallets_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lottery_tickets
    ADD CONSTRAINT lottery_tickets_wallet_id_wallets_id_fk FOREIGN KEY (wallet_id) REFERENCES public.wallets(id) ON DELETE SET NULL;


--
-- Name: markets markets_fixture_id_fixtures_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.markets
    ADD CONSTRAINT markets_fixture_id_fixtures_id_fk FOREIGN KEY (fixture_id) REFERENCES public.fixtures(id) ON DELETE CASCADE;


--
-- Name: notifications notifications_user_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: odds odds_market_id_markets_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.odds
    ADD CONSTRAINT odds_market_id_markets_id_fk FOREIGN KEY (market_id) REFERENCES public.markets(id) ON DELETE CASCADE;


--
-- Name: password_reset_otps password_reset_otps_user_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_reset_otps
    ADD CONSTRAINT password_reset_otps_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: kelpay_deposits kelpay_deposits_user_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kelpay_deposits
    ADD CONSTRAINT kelpay_deposits_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: kelpay_deposits kelpay_deposits_wallet_id_wallets_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kelpay_deposits
    ADD CONSTRAINT kelpay_deposits_wallet_id_wallets_id_fk FOREIGN KEY (wallet_id) REFERENCES public.wallets(id) ON DELETE CASCADE;


--
-- Name: referral_rewards referral_rewards_referred_user_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.referral_rewards
    ADD CONSTRAINT referral_rewards_referred_user_id_users_id_fk FOREIGN KEY (referred_user_id) REFERENCES public.users(id);


--
-- Name: referral_rewards referral_rewards_referrer_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.referral_rewards
    ADD CONSTRAINT referral_rewards_referrer_id_users_id_fk FOREIGN KEY (referrer_id) REFERENCES public.users(id);


--
-- Name: scraper_logs scraper_logs_game_id_lottery_games_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scraper_logs
    ADD CONSTRAINT scraper_logs_game_id_lottery_games_id_fk FOREIGN KEY (game_id) REFERENCES public.lottery_games(id) ON DELETE CASCADE;


--
-- Name: settlement_logs settlement_logs_draw_id_lottery_draws_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.settlement_logs
    ADD CONSTRAINT settlement_logs_draw_id_lottery_draws_id_fk FOREIGN KEY (draw_id) REFERENCES public.lottery_draws(id) ON DELETE SET NULL;


--
-- Name: settlement_logs settlement_logs_game_id_lottery_games_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.settlement_logs
    ADD CONSTRAINT settlement_logs_game_id_lottery_games_id_fk FOREIGN KEY (game_id) REFERENCES public.lottery_games(id) ON DELETE SET NULL;


--
-- Name: transactions transactions_wallet_id_wallets_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transactions
    ADD CONSTRAINT transactions_wallet_id_wallets_id_fk FOREIGN KEY (wallet_id) REFERENCES public.wallets(id) ON DELETE CASCADE;


--
-- Name: vouchers vouchers_agent_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vouchers
    ADD CONSTRAINT vouchers_agent_id_users_id_fk FOREIGN KEY (agent_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: vouchers vouchers_redeemed_by_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vouchers
    ADD CONSTRAINT vouchers_redeemed_by_users_id_fk FOREIGN KEY (redeemed_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: wallets wallets_user_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallets
    ADD CONSTRAINT wallets_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: withdrawals withdrawals_clerk_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.withdrawals
    ADD CONSTRAINT withdrawals_clerk_id_users_id_fk FOREIGN KEY (clerk_id) REFERENCES public.users(id);


--
-- Name: withdrawals withdrawals_lottery_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.withdrawals
    ADD CONSTRAINT withdrawals_lottery_ticket_id_fkey FOREIGN KEY (lottery_ticket_id) REFERENCES public.lottery_tickets(id);


--
-- Name: withdrawals withdrawals_user_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.withdrawals
    ADD CONSTRAINT withdrawals_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--



CREATE INDEX IF NOT EXISTS idx_kelpay_deposits_transaction_id ON public.kelpay_deposits (kelpay_transaction_id);
CREATE INDEX IF NOT EXISTS idx_withdrawals_kelpay_payout_transaction ON public.withdrawals (kelpay_payout_id, kelpay_transaction_id);
CREATE INDEX IF NOT EXISTS idx_webhook_logs_event_type_created_at ON public.webhook_logs (event_type, created_at);
