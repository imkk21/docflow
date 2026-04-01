# Software Architecture Decision Record
## ADR-042: Adopting Microservices for the Payments Domain

**Status:** Accepted  
**Date:** 2024-09-12  
**Authors:** Platform Engineering Team  

---

## Context

The current monolithic payments service handles authorization, capture, refunds, chargebacks, and reconciliation within a single deployable unit. As transaction volume has grown to over 2 million daily transactions, the team experiences:

- Deployment bottlenecks (releasing one feature requires full service redeploy)
- Scaling inefficiencies (authorization spikes require scaling all components)
- Test suite execution time exceeding 45 minutes
- Increased on-call cognitive load due to large codebase surface area

## Decision

We will decompose the payments monolith into four bounded-context services:

1. **Authorization Service** — Handles card authorization requests with sub-100ms SLA
2. **Capture & Settlement Service** — Manages fund capture and batch settlement
3. **Refund Service** — Processes customer refunds and partial credits
4. **Reconciliation Service** — Nightly reconciliation against card network reports

## Architecture

Each service will:
- Own its own PostgreSQL database schema (database-per-service pattern)
- Communicate asynchronously via Apache Kafka for non-critical paths
- Expose gRPC interfaces for synchronous service-to-service calls
- Publish domain events to an event store for audit and replay

The API Gateway will handle external routing, authentication, and rate limiting, presenting a unified REST surface to clients regardless of internal decomposition.

## Consequences

**Positive:**
- Independent deployability eliminates cross-team release coordination
- Authorization service can scale independently during peak periods
- Smaller codebases reduce cognitive load and improve test times
- Failure isolation prevents cascading failures across payment flows

**Negative:**
- Distributed transaction complexity (we will use the Saga pattern for multi-step flows)
- Increased operational overhead (more services to monitor and deploy)
- Network latency introduced between services
- Data consistency is eventual rather than transactional across service boundaries

## Implementation Plan

Phase 1 (Q4 2024): Extract Authorization Service — highest ROI due to scaling needs  
Phase 2 (Q1 2025): Extract Refund Service — isolated enough to be low-risk  
Phase 3 (Q2 2025): Extract Reconciliation Service — batch workload, easiest to decouple  
Phase 4 (Q3 2025): Capture & Settlement — most complex, requires careful saga design  

## Alternatives Considered

- **Modular Monolith**: Rejected — doesn't solve scaling problem
- **Full serverless**: Rejected — cold starts incompatible with authorization latency SLA
- **CQRS only**: Rejected — addresses read scaling but not deployment bottlenecks

## References

- [Domain-Driven Design — Eric Evans]
- [Building Microservices — Sam Newman, 2nd Edition]
- [Saga Pattern for Distributed Transactions]
