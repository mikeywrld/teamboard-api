import { DataTypes } from 'sequelize';

export function defineProject(sequelize) {
  return sequelize.define(
    'Project',
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
      },
      name: {
        type: DataTypes.STRING(120),
        allowNull: false
      },
      description: {
        type: DataTypes.TEXT,
        allowNull: true
      },
      joinCode: {
        type: DataTypes.STRING(20),
        allowNull: false,
        unique: true,
        field: 'join_code'
      },
      ownerId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        field: 'owner_id'
      },
      createdAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
        field: 'created_at'
      }
    },
    {
      tableName: 'projects',
      timestamps: false,
      underscored: true
    }
  );
}
