import {
  Args,
  Context,
  Field,
  GraphQLISODateTime,
  Int,
  ObjectType,
  Query,
  Resolver,
} from '@nestjs/graphql';
import type { ApiGraphqlContext } from '../../infrastructure/graphql/graphql-context.js';
import { AuthService } from './auth.service.js';

@ObjectType()
class CurrentUser {
  @Field(() => String) id!: string;
  @Field(() => String) status!: string;
  @Field(() => Boolean) emailVerified!: boolean;
}
@ObjectType()
class CurrentSession {
  @Field(() => String) id!: string;
  @Field(() => String) client!: string;
  @Field(() => String) scope!: string;
  @Field(() => Int) contextVersion!: number;
  @Field(() => GraphQLISODateTime) idleExpiresAt!: Date;
  @Field(() => GraphQLISODateTime) absoluteExpiresAt!: Date;
}
@ObjectType()
class MembershipTenant {
  @Field(() => String) id!: string;
  @Field(() => String) name!: string;
  @Field(() => String) slug!: string;
}
@ObjectType()
class SelectedTenant extends MembershipTenant {
  @Field(() => String) membershipId!: string;
  @Field(() => [String]) permissions!: readonly string[];
}
@ObjectType()
class CurrentIdentity {
  @Field(() => CurrentUser) user!: CurrentUser;
  @Field(() => CurrentSession) session!: CurrentSession;
  @Field(() => SelectedTenant, { nullable: true })
  selectedTenant!: SelectedTenant | null;
}
@ObjectType()
class OwnMembership {
  @Field(() => String) id!: string;
  @Field(() => MembershipTenant) tenant!: MembershipTenant;
}
@Resolver()
export class AuthResolver {
  constructor(private readonly auth: AuthService) {}
  @Query(() => CurrentIdentity, { name: 'me', nullable: true })
  me(@Context() context: ApiGraphqlContext) {
    return this.auth.me(this.auth.requestProof(context.req));
  }
  @Query(() => [OwnMembership], { name: 'myMemberships', nullable: true })
  memberships(
    @Context() context: ApiGraphqlContext,
    @Args('cursor', { type: () => String, nullable: true }) cursor?: string,
  ) {
    return this.auth.memberships(this.auth.requestProof(context.req), cursor);
  }
}
