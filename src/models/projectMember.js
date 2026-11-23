import { DataTypes } from 'sequelize';

export function defineProjectMember(sequelize) {
  return sequelize.define(
    'ProjectMember',
    {
      projectId: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        allowNull: false,
        field: 'project_id'
      },
      userId: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        allowNull: false,
        field: 'user_id'
      },
      role: {
        type: DataTypes.ENUM('owner', 'member'),
        allowNull: false,
        defaultValue: 'member'
      },
      joinedAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
        field: 'joined_at'
      }
    },
    {
      tableName: 'project_members',
      timestamps: false,
      underscored: true,
      indexes: [{ fields: ['user_id'] }]
    }
  );
}
