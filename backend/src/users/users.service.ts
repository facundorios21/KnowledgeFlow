import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User, UserDocument } from './schemas/user.schema';
import { UserRole } from '../common/decorators/roles.decorator';
import { CustomLoggerService } from '../common/logger/custom-logger.service';

export interface KeycloakProfilePayload {
  keycloakUserId: string;
  email: string;
  emailVerified?: boolean;
  name: string;
  roles?: string[];
}

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly logger: CustomLoggerService,
  ) {}

  async findOrCreateFromKeycloak(profile: KeycloakProfilePayload): Promise<UserDocument> {
    try {
      return await this.synchronize(profile);
    } catch (error) {
      // The first page of a new user sends several requests at once: another one created it
      const created =
        (error as { code?: number }).code === 11000 &&
        (await this.findByKeycloakUserId(profile.keycloakUserId));
      if (!created) {
        throw error;
      }
      return created;
    }
  }

  private async synchronize(profile: KeycloakProfilePayload): Promise<UserDocument> {
    const { keycloakUserId, email, emailVerified, name, roles = [] } = profile;

    // Check if user exists by keycloakUserId
    let user = await this.findByKeycloakUserId(keycloakUserId);

    // Map roles: if roles contain 'admin' or 'ADMIN', grant UserRole.ADMIN
    const isAdmin = roles.some((r) => r.toUpperCase() === 'ADMIN');
    const mappedRole = isAdmin ? UserRole.ADMIN : UserRole.USER;

    if (!user) {
      // Check if user exists by email (e.g. pre-provisioned). Only if Keycloak verified it:
      // otherwise, anyone could register with the email of somebody else and get their documents
      user = emailVerified ? await this.findByEmail(email) : null;

      if (user) {
        user.keycloakUserId = keycloakUserId;
        user.name = name || user.name;
        user.role = mappedRole;
        await user.save();
        this.logger.log(`Linked existing user email ${email} to Keycloak user ${keycloakUserId}`, 'UsersService');
      } else {
        user = await this.userModel.create({
          keycloakUserId,
          email: email.toLowerCase(),
          name: name || email.split('@')[0],
          role: mappedRole,
        });
        this.logger.log(`Created new local user profile for Keycloak user ${keycloakUserId} (${email})`, 'UsersService');
      }
    } else {
      // Keycloak decides the role, also when it takes the admin role away
      let changed = false;
      if (name && user.name !== name) {
        user.name = name;
        changed = true;
      }
      if (user.email !== email.toLowerCase() && !(await this.findByEmail(email))) {
        user.email = email.toLowerCase();
        changed = true;
      }
      if (user.role !== mappedRole) {
        user.role = mappedRole;
        changed = true;
      }
      if (changed) {
        await user.save();
      }
    }

    return user;
  }

  async findById(id: string): Promise<UserDocument> {
    const user = await this.userModel.findById(id).exec();
    if (!user) {
      throw new NotFoundException(`User with ID ${id} not found`);
    }
    return user;
  }

  async findByKeycloakUserId(keycloakUserId: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ keycloakUserId }).exec();
  }

  async findByEmail(email: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ email: email.toLowerCase() }).exec();
  }

  async findAll(): Promise<UserDocument[]> {
    return this.userModel.find().exec();
  }
}
